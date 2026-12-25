using System.Management.Automation;
using System.Management.Automation.Runspaces;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Alm4Dataverse.Toolbox;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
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

    [JsonRpcMethod("setup/start")]
    public async Task<SetupStartResponse> StartSetupAsync(
        string provider,
        string workingDirectory,
        string? tenantId = null,
        string? preferredUsername = null,
        bool switchAccount = false,
        int? port = null,
        string? setupScriptPath = null,
        string? launcherMode = null,
        string? repositoryFullName = null,
        string? organization = null,
        string? project = null,
        string? repositoryName = null,
        bool newRepository = false,
        bool dashboard = false,
        bool createSharedRepositoryOnly = false,
        bool sharedRepositoryOnly = false,
        CancellationToken cancellationToken = default)
    {
        var normalizedProvider = NormalizeProvider(provider);
        var normalizedMode = NormalizeLauncherMode(launcherMode);
        var request = new SetupStartRequest(
            normalizedProvider,
            workingDirectory,
            tenantId,
            preferredUsername,
            switchAccount,
            port,
            setupScriptPath,
            normalizedMode,
            repositoryFullName,
            organization,
            project,
            repositoryName,
            newRepository,
            Dashboard: dashboard,
            CreateSharedRepositoryOnly: createSharedRepositoryOnly,
            SharedRepositoryOnly: sharedRepositoryOnly);
        var normalizedWorkingDirectory = ResolveWorkingDirectory(request);

        var (release, scriptPath) = await ResolveScriptAsync(
            normalizedProvider,
            normalizedWorkingDirectory,
            request.SetupScriptPath,
            cancellationToken).ConfigureAwait(false);

        await NotifyAsync(
            "setup/progress",
            new { stage = "start", message = $"Starting the {(dashboard ? "dashboard" : "setup")} host…" },
            cancellationToken).ConfigureAwait(false);

        var response = await _launcher.StartAsync(
            request with { WorkingDirectory = normalizedWorkingDirectory },
            release,
            scriptPath,
            cancellationToken).ConfigureAwait(false);

        await NotifyAsync(
            "setup/progress",
            new
            {
                stage = "ready",
                message = normalizedMode == "SignIn"
                    ? "The sign-in page is ready."
                    : dashboard
                        ? "The dashboard is ready."
                        : "The setup wizard is ready.",
            },
            cancellationToken).ConfigureAwait(false);
        return response;
    }

    [JsonRpcMethod("repositories/list")]
    public async Task<JObject> ListRepositoriesAsync(
        string provider,
        string? tenantId = null,
        string? preferredUsername = null,
        string? setupScriptPath = null,
        CancellationToken cancellationToken = default)
    {
        var normalizedProvider = NormalizeProvider(provider);
        var workspace = GetLauncherWorkspace(normalizedProvider, launcherMode: "list");
        var (_, scriptPath) = await ResolveScriptAsync(
            normalizedProvider,
            workspace,
            setupScriptPath,
            cancellationToken).ConfigureAwait(false);

        var stateDirectory = Path.Combine(workspace, ".alm4dataverse");
        Directory.CreateDirectory(stateDirectory);
        var resultPath = Path.Combine(stateDirectory, $"repositories-{Guid.NewGuid():N}.json");

        try
        {
            await RunLauncherOperationAsync(
                scriptPath,
                workspace,
                tenantId,
                resultPath,
                cancellationToken,
                preferredUsername: preferredUsername).ConfigureAwait(false);

            if (!File.Exists(resultPath))
            {
                throw new SetupWorkerException(
                    "The setup script did not return a repository list. Update to an ALM4Dataverse setup release that supports launcher operations.");
            }

            var json = await File.ReadAllTextAsync(resultPath, cancellationToken).ConfigureAwait(false);
            return JObject.Parse(json);
        }
        finally
        {
            try
            {
                if (File.Exists(resultPath))
                {
                    File.Delete(resultPath);
                }
            }
            catch
            {
                // Cleanup is best effort.
            }
        }
    }

    [JsonRpcMethod("setup/check-prerequisites")]
    public async Task<JObject> CheckPrerequisitesAsync(
        string provider,
        string? setupScriptPath = null,
        CancellationToken cancellationToken = default)
    {
        var normalizedProvider = NormalizeProvider(provider);
        var workspace = GetLauncherWorkspace(normalizedProvider, launcherMode: "prerequisites");
        var (release, scriptPath) = await ResolveScriptAsync(
            normalizedProvider,
            workspace,
            setupScriptPath,
            cancellationToken).ConfigureAwait(false);

        var stateDirectory = Path.Combine(workspace, ".alm4dataverse");
        Directory.CreateDirectory(stateDirectory);
        var resultPath = Path.Combine(stateDirectory, $"prerequisites-{Guid.NewGuid():N}.json");

        try
        {
            try
            {
                await RunLauncherOperationAsync(
                    scriptPath,
                    workspace,
                    tenantId: null,
                    resultPath,
                    cancellationToken,
                    launcherMode: "CheckPrerequisites").ConfigureAwait(false);
            }
            catch (SetupWorkerException error) when (
                error.Message.Contains("LauncherMode", StringComparison.OrdinalIgnoreCase) ||
                error.Message.Contains("CheckPrerequisites", StringComparison.OrdinalIgnoreCase))
            {
                throw new SetupWorkerException(
                    $"The selected ALM4Dataverse setup release does not support prerequisite reporting: {error.Message}",
                    error);
            }

            if (!File.Exists(resultPath))
            {
                throw new SetupWorkerException(
                    "The selected ALM4Dataverse setup release does not support prerequisite reporting. Update to a release that supports CheckPrerequisites.");
            }

            var result = JObject.Parse(await File.ReadAllTextAsync(resultPath, cancellationToken).ConfigureAwait(false));
            if (result.Value<int?>("schemaVersion") != 1 ||
                !string.Equals(result.Value<string>("product"), "ALM4Dataverse", StringComparison.Ordinal) ||
                !string.Equals(result.Value<string>("operation"), "CheckPrerequisites", StringComparison.Ordinal) ||
                !string.Equals(result.Value<string>("provider"), normalizedProvider, StringComparison.Ordinal) ||
                result["prerequisites"] is not JArray prerequisites)
            {
                throw new SetupWorkerException("The selected ALM4Dataverse setup release returned an invalid prerequisite response.");
            }

            foreach (var prerequisite in prerequisites)
            {
                if (prerequisite is not JObject item ||
                    string.IsNullOrWhiteSpace(item.Value<string>("id")) ||
                    string.IsNullOrWhiteSpace(item.Value<string>("name")) ||
                    string.IsNullOrWhiteSpace(item.Value<string>("command")) ||
                    item.Value<bool?>("present") is null ||
                    item.Value<bool?>("setupWillInstall") is null)
                {
                    throw new SetupWorkerException("The selected ALM4Dataverse setup release returned an invalid prerequisite entry.");
                }
            }

            result["setupVersion"] = release.Version;
            result["setupReleaseTag"] = release.Tag;
            return result;
        }
        finally
        {
            try
            {
                if (File.Exists(resultPath))
                {
                    File.Delete(resultPath);
                }
            }
            catch
            {
                // Cleanup is best effort.
            }
        }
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

    private static string ResolveWorkingDirectory(SetupStartRequest request)
    {
        var sharedRepositoryModeCount =
            (request.CreateSharedRepositoryOnly ? 1 : 0) +
            (request.SharedRepositoryOnly ? 1 : 0);
        if (request.CreateSharedRepositoryOnly && request.SharedRepositoryOnly)
        {
            throw new SetupWorkerException("Create shared repository and update shared repository modes cannot be combined.");
        }
        if (sharedRepositoryModeCount > 0 && (request.NewRepository || request.Dashboard))
        {
            throw new SetupWorkerException("A shared repository action cannot include a new application repository or dashboard target.");
        }
        if (request.CreateSharedRepositoryOnly || request.SharedRepositoryOnly)
        {
            if (!string.IsNullOrWhiteSpace(request.WorkingDirectory) || HasRepositoryTarget(request))
            {
                throw new SetupWorkerException("A shared repository action cannot include an existing folder or repository.");
            }
            return GetSharedRepositoryWorkspace(
                request.Provider,
                request.CreateSharedRepositoryOnly ? "create" : "update");
        }
        if (request.NewRepository)
        {
            if (!string.IsNullOrWhiteSpace(request.WorkingDirectory) || HasRepositoryTarget(request))
            {
                throw new SetupWorkerException("A new repository target cannot include an existing folder or repository.");
            }
            return GetNewRepositoryWorkspace(request.Provider);
        }

        if (!string.IsNullOrWhiteSpace(request.WorkingDirectory))
        {
            var normalized = Path.GetFullPath(request.WorkingDirectory.Trim());
            if (!Directory.Exists(normalized))
            {
                throw new SetupWorkerException("The selected working folder does not exist.");
            }
            return normalized;
        }

        if (request.LauncherMode == "SignIn" || HasRepositoryTarget(request))
        {
            return GetLauncherWorkspace(
                request.Provider,
                request.RepositoryFullName,
                request.Organization,
                request.Project,
                request.RepositoryName,
                request.LauncherMode == "SignIn" ? "signin" : "setup");
        }

        throw new SetupWorkerException("Select the working folder where setup should run.");
    }

    private static string GetSharedRepositoryWorkspace(string provider, string action)
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (string.IsNullOrWhiteSpace(root))
        {
            root = Path.GetTempPath();
        }
        var path = Path.Combine(
            root,
            "ALM4Dataverse",
            "Toolbox",
            provider,
            $"shared-repository-{action}",
            Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(path);
        return path;
    }

    private static string GetNewRepositoryWorkspace(string provider)
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (string.IsNullOrWhiteSpace(root))
        {
            root = Path.GetTempPath();
        }
        var path = Path.Combine(
            root,
            "ALM4Dataverse",
            "Toolbox",
            provider,
            "new-repository",
            Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(path);
        return path;
    }

    private static bool HasRepositoryTarget(SetupStartRequest request)
    {
        return !string.IsNullOrWhiteSpace(request.RepositoryFullName) ||
               !string.IsNullOrWhiteSpace(request.Organization) ||
               !string.IsNullOrWhiteSpace(request.Project) ||
               !string.IsNullOrWhiteSpace(request.RepositoryName);
    }

    private static string GetLauncherWorkspace(
        string provider,
        string? repositoryFullName = null,
        string? organization = null,
        string? project = null,
        string? repositoryName = null,
        string launcherMode = "setup")
    {
        var identity = launcherMode == "signin"
            ? "signin"
            : launcherMode == "list"
                ? "repositories"
                : launcherMode == "prerequisites"
                    ? "prerequisites"
                    : !string.IsNullOrWhiteSpace(repositoryFullName)
                    ? repositoryFullName
                    : $"{organization}/{project}/{repositoryName}";
        var safeName = SanitizeWorkspaceName(identity);
        if (launcherMode == "setup" &&
            (!string.IsNullOrWhiteSpace(repositoryFullName) ||
             !string.IsNullOrWhiteSpace(organization) ||
             !string.IsNullOrWhiteSpace(project) ||
             !string.IsNullOrWhiteSpace(repositoryName)))
        {
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(identity))).ToLowerInvariant()[..8];
            safeName = $"{safeName}-{hash}";
        }
        var root = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (string.IsNullOrWhiteSpace(root))
        {
            root = Path.GetTempPath();
        }
        var path = Path.Combine(root, "ALM4Dataverse", "Toolbox", provider, safeName);
        Directory.CreateDirectory(path);
        return path;
    }

    private static string SanitizeWorkspaceName(string value)
    {
        var normalized = (value ?? string.Empty).Trim().ToLowerInvariant();
        var builder = new StringBuilder();
        var lastWasDash = false;
        foreach (var character in normalized)
        {
            if (char.IsLetterOrDigit(character) || character is '.' or '_' or '-')
            {
                builder.Append(character);
                lastWasDash = false;
            }
            else if (!lastWasDash)
            {
                builder.Append('-');
                lastWasDash = true;
            }
        }
        var safe = builder.ToString().Trim('-', '.');
        if (safe.Length == 0)
        {
            safe = "default";
        }
        if (safe.Length > 80)
        {
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(normalized))).ToLowerInvariant()[..8];
            safe = $"{safe[..60]}-{hash}";
        }
        return safe;
    }

    private async Task<(ReleaseInfo Release, string ScriptPath)> ResolveScriptAsync(
        string provider,
        string workingDirectory,
        string? setupScriptPath,
        CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(setupScriptPath))
        {
            if (!string.Equals(Environment.GetEnvironmentVariable("ALM4D_ALLOW_LOCAL_SETUP"), "1", StringComparison.Ordinal))
            {
                throw new SetupWorkerException("Local setup sources are disabled. Set ALM4D_ALLOW_LOCAL_SETUP=1 for development.");
            }
            string localScriptPath;
            try
            {
                localScriptPath = Path.GetFullPath(setupScriptPath.Trim());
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
            var localRelease = new ReleaseInfo("local", "local", provider, Path.GetFileName(localScriptPath), localScriptPath, "", null);
            return (localRelease, localScriptPath);
        }

        await NotifyAsync("setup/progress", new { stage = "release", message = $"Verifying the pinned ALM4Dataverse {ReleaseResolver.PinnedVersion} release…" }, cancellationToken).ConfigureAwait(false);
        var release = _resolver.Resolve(provider);

        await NotifyAsync("setup/progress", new { stage = "download", message = $"Downloading ALM4Dataverse {release.Version} setup script…" }, cancellationToken).ConfigureAwait(false);
        var scriptPath = await _resolver.DownloadAndVerifyAsync(release, workingDirectory, cancellationToken).ConfigureAwait(false);

        await NotifyAsync("setup/progress", new { stage = "verify", message = "Verified the setup script against the pinned SHA-256." }, cancellationToken).ConfigureAwait(false);
        return (release, scriptPath);
    }

    private static async Task RunLauncherOperationAsync(
        string scriptPath,
        string workingDirectory,
        string? tenantId,
        string resultPath,
        CancellationToken cancellationToken,
        string launcherMode = "ListRepositories",
        string? preferredUsername = null)
    {
        SetupLauncher.ApplyProcessEnvironment(workingDirectory);
        using var runspace = RunspaceFactory.CreateRunspace(InitialSessionState.CreateDefault());
        runspace.Open();
        runspace.SessionStateProxy.Path.SetLocation(workingDirectory);

        using var shell = PowerShell.Create();
        shell.Runspace = runspace;
        shell.AddCommand(scriptPath)
            .AddParameter("NoBrowser", new SwitchParameter(true))
            .AddParameter("LauncherMode", launcherMode)
            .AddParameter("LauncherResultPath", resultPath);
        if (!string.IsNullOrWhiteSpace(tenantId))
        {
            shell.AddParameter("TenantId", tenantId);
        }
        if (!string.IsNullOrWhiteSpace(preferredUsername))
        {
            shell.AddParameter("PreferredUsername", preferredUsername.Trim());
        }

        var invoke = Task.Run(() =>
        {
            try
            {
                shell.Invoke();
            }
            catch (PipelineStoppedException)
            {
                // Cancellation is reported by the caller.
            }
        }, cancellationToken);

        try
        {
            await invoke.WaitAsync(TimeSpan.FromMinutes(3), cancellationToken).ConfigureAwait(false);
        }
        catch
        {
            try
            {
                shell.Stop();
            }
            catch
            {
                // The pipeline may already have completed.
            }
            throw;
        }

        if (!File.Exists(resultPath) && shell.HadErrors)
        {
            var message = string.Join(
                Environment.NewLine,
                shell.Streams.Error.Select(error => error.ToString()).Where(line => !string.IsNullOrWhiteSpace(line)));
            throw new SetupWorkerException(
                string.IsNullOrWhiteSpace(message)
                    ? "The setup script did not return a repository list."
                    : message);
        }
    }

    private static string NormalizeLauncherMode(string? launcherMode)
    {
        var value = launcherMode?.Trim();
        if (string.IsNullOrEmpty(value) || string.Equals(value, "full", StringComparison.OrdinalIgnoreCase))
        {
            return "Full";
        }
        if (string.Equals(value, "signin", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(value, "sign-in", StringComparison.OrdinalIgnoreCase))
        {
            return "SignIn";
        }
        if (string.Equals(value, "listrepositories", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(value, "list-repositories", StringComparison.OrdinalIgnoreCase))
        {
            return "ListRepositories";
        }
        throw new SetupWorkerException("The launcher mode must be full, signin or listrepositories.");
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
