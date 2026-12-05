using Newtonsoft.Json;
using StreamJsonRpc;

namespace Alm4Dataverse.SetupWorker;

public sealed class WorkerMethods : IDisposable
{
    private readonly JsonRpc _rpc;
    private readonly ReleaseResolver _resolver = new();
    private readonly SetupLauncher _launcher = new();

    public WorkerMethods(JsonRpc rpc)
    {
        _rpc = rpc;
    }

    [JsonRpcMethod("platform/initialize")]
    public object Initialize(string protocol, int protocolVersion)
    {
        if (!string.Equals(protocol, "jsonrpc-stdio-v1", StringComparison.Ordinal) || protocolVersion != 1)
        {
            throw new SetupWorkerException("Unsupported PPTB worker protocol.");
        }
        return new { protocol, protocolVersion };
    }

    [JsonRpcMethod("release/resolve")]
    public async Task<ReleaseInfo> ResolveReleaseAsync(string provider, string? tag = null, CancellationToken cancellationToken = default)
    {
        return await _resolver.ResolveAsync(NormalizeProvider(provider), tag, cancellationToken).ConfigureAwait(false);
    }

    [JsonRpcMethod("setup/start")]
    public async Task<SetupStartResponse> StartSetupAsync(
        string provider,
        string workingDirectory,
        string? tenantId = null,
        string? @ref = null,
        int? port = null,
        string? releaseTag = null,
        string? setupScriptPath = null,
        CancellationToken cancellationToken = default)
    {
        var request = new SetupStartRequest(provider, workingDirectory, tenantId, @ref, port, releaseTag, setupScriptPath);
        var normalizedProvider = NormalizeProvider(request.Provider);
        if (string.IsNullOrWhiteSpace(request.WorkingDirectory))
        {
            throw new SetupWorkerException("Select the working folder where setup should run.");
        }
        var normalizedWorkingDirectory = Path.GetFullPath(request.WorkingDirectory.Trim());
        if (!Directory.Exists(normalizedWorkingDirectory))
        {
            throw new SetupWorkerException("The selected working folder does not exist.");
        }

        ReleaseInfo release;
        string scriptPath;
        if (!string.IsNullOrWhiteSpace(request.SetupScriptPath))
        {
            if (!string.Equals(Environment.GetEnvironmentVariable("ALM4D_ALLOW_LOCAL_SETUP"), "1", StringComparison.Ordinal))
            {
                throw new SetupWorkerException("Local setup sources are disabled. Set ALM4D_ALLOW_LOCAL_SETUP=1 for development.");
            }
            string localScriptPath;
            try
            {
                localScriptPath = Path.GetFullPath(request.SetupScriptPath.Trim());
            }
            catch (Exception error)
            {
                throw new SetupWorkerException("The local setup script path is not valid.", error);
            }
            if (!File.Exists(localScriptPath))
            {
                throw new SetupWorkerException("The local setup script was not found.");
            }
            if (!string.Equals(Path.GetExtension(localScriptPath), ".ps1", StringComparison.OrdinalIgnoreCase))
            {
                throw new SetupWorkerException("The local setup source must be a .ps1 file.");
            }

            await NotifyAsync("setup/progress", new { stage = "local", message = $"Using local setup script {Path.GetFileName(localScriptPath)}…" }, cancellationToken).ConfigureAwait(false);
            release = new ReleaseInfo("local", "local", normalizedProvider, Path.GetFileName(localScriptPath), localScriptPath, "", null);
            scriptPath = localScriptPath;
        }
        else
        {
            await NotifyAsync("setup/progress", new { stage = "release", message = "Resolving the latest ALM4Dataverse release…" }, cancellationToken).ConfigureAwait(false);
            release = await _resolver.ResolveAsync(normalizedProvider, request.ReleaseTag, cancellationToken).ConfigureAwait(false);

            await NotifyAsync("setup/progress", new { stage = "download", message = $"Downloading ALM4Dataverse {release.Version} setup script…" }, cancellationToken).ConfigureAwait(false);
            scriptPath = await _resolver.DownloadAndVerifyAsync(release, normalizedWorkingDirectory, cancellationToken).ConfigureAwait(false);

            await NotifyAsync("setup/progress", new { stage = "verify", message = "Verified the setup script SHA-256." }, cancellationToken).ConfigureAwait(false);
        }

        await NotifyAsync("setup/progress", new { stage = "start", message = "Starting the setup host…" }, cancellationToken).ConfigureAwait(false);

        var response = await _launcher.StartAsync(request with { Provider = normalizedProvider }, release, scriptPath, cancellationToken).ConfigureAwait(false);

        await NotifyAsync("setup/progress", new { stage = "ready", message = "The setup wizard is ready." }, cancellationToken).ConfigureAwait(false);
        return response;
    }

    [JsonRpcMethod("setup/status")]
    public object GetStatus()
    {
        return _launcher.GetStatus();
    }

    [JsonRpcMethod("setup/stop")]
    public async Task<object> StopSetupAsync()
    {
        await _launcher.StopAsync().ConfigureAwait(false);
        return new { stopped = true };
    }

    private async Task NotifyAsync(string method, object payload, CancellationToken cancellationToken)
    {
        try
        {
            await _rpc.NotifyAsync(method, payload).WaitAsync(TimeSpan.FromSeconds(2), cancellationToken).ConfigureAwait(false);
        }
        catch
        {
            // Progress is advisory; a disconnected host must not fail setup.
        }
    }

    private static string NormalizeProvider(string? provider)
    {
        var value = provider?.Trim().ToLowerInvariant();
        return value switch
        {
            "github" => "github",
            "azdo" => "azdo",
            _ => throw new SetupWorkerException("The setup provider must be github or azdo."),
        };
    }

    public void Dispose()
    {
        _launcher.Dispose();
    }
}
