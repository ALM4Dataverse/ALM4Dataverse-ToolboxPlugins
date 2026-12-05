using System.Management.Automation;
using System.Management.Automation.Runspaces;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Alm4Dataverse.SetupWorker;

public sealed record SetupStartRequest(
    [property: JsonProperty("provider")] string Provider,
    [property: JsonProperty("workingDirectory")] string WorkingDirectory,
    [property: JsonProperty("tenantId")] string? TenantId = null,
    [property: JsonProperty("ref")] string? Ref = null,
    [property: JsonProperty("port")] int? Port = null,
    [property: JsonProperty("releaseTag")] string? ReleaseTag = null,
    [property: JsonProperty("setupScriptPath")] string? SetupScriptPath = null);

public sealed record SetupStartResponse(
    [property: JsonProperty("pid")] int Pid,
    [property: JsonProperty("url")] string Url,
    [property: JsonProperty("provider")] string Provider,
    [property: JsonProperty("setupVersion")] string SetupVersion,
    [property: JsonProperty("scriptPath")] string ScriptPath,
    [property: JsonProperty("workingDirectory")] string WorkingDirectory);

public sealed partial class SetupLauncher : IDisposable
{
    private static readonly TimeSpan StartupTimeout = TimeSpan.FromSeconds(120);
    private const int MaximumRememberedLines = 200;

    private readonly object _gate = new();
    private readonly Queue<string> _lastLines = new();
    private PowerShell? _shell;
    private Runspace? _runspace;
    private TaskCompletionSource? _completion;
    private bool _running;
    private bool _stopping;
    private string? _url;
    private string? _scriptPath;
    private string? _provider;
    private string? _setupVersion;
    private string? _workingDirectory;
    private int? _exitCode;
    private string? _lastError;
    private string? _logPath;
    private TaskCompletionSource<string>? _urlSource;

    [GeneratedRegex(@"\x1B\[[0-9;]*m", RegexOptions.CultureInvariant)]
    private static partial Regex AnsiEscape();

    [GeneratedRegex(@"^ALM4Dataverse setup is available at:\s*(?<url>http://127\.0\.0\.1:\d+/\?token=[A-Za-z0-9_-]+)\s*$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex SetupUrlLine();

    [GeneratedRegex(@"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$", RegexOptions.CultureInvariant)]
    private static partial Regex TenantDomainPattern();

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$", RegexOptions.CultureInvariant)]
    private static partial Regex RefPattern();

    [GeneratedRegex(@"token=[^&\s]+", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex TokenPattern();

    public async Task<SetupStartResponse> StartAsync(SetupStartRequest request, ReleaseInfo release, string scriptPath, CancellationToken cancellationToken)
    {
        var provider = request.Provider?.Trim().ToLowerInvariant();
        if (provider is not ("github" or "azdo"))
        {
            throw new SetupWorkerException("The setup provider must be github or azdo.");
        }

        var workingDirectory = Path.GetFullPath(request.WorkingDirectory?.Trim() ?? "");
        if (!Directory.Exists(workingDirectory))
        {
            throw new SetupWorkerException("The selected working folder does not exist.");
        }

        var tenantId = ValidateTenant(request.TenantId);
        var setupRef = ValidateRef(request.Ref);
        var port = ValidatePort(request.Port);

        var stateDirectory = Path.Combine(workingDirectory, ".alm4dataverse");
        Directory.CreateDirectory(stateDirectory);
        var handshakePath = Path.Combine(stateDirectory, "setup-host.json");
        try
        {
            if (File.Exists(handshakePath))
            {
                File.Delete(handshakePath);
            }
        }
        catch (Exception error)
        {
            throw new SetupWorkerException(
                "A previous setup result could not be cleared from the selected folder. Delete .alm4dataverse/setup-host.json and try again.",
                error);
        }

        var urlSource = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        var completion = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_gate)
        {
            if (_running)
            {
                throw new SetupWorkerException("A setup process is already running. Stop it before starting another one.");
            }
            _running = true;
            _stopping = false;
            _completion = completion;
            _urlSource = urlSource;
            _url = null;
            _scriptPath = scriptPath;
            _provider = provider;
            _setupVersion = release.Version;
            _workingDirectory = workingDirectory;
            _exitCode = null;
            _lastError = null;
            _lastLines.Clear();
            _logPath = Path.Combine(stateDirectory, "setup-worker.log");
        }

        PowerShell? shell = null;
        Runspace? runspace = null;
        try
        {
            ApplyProcessEnvironment(workingDirectory);

            runspace = RunspaceFactory.CreateRunspace(InitialSessionState.CreateDefault());
            runspace.Open();
            runspace.SessionStateProxy.Path.SetLocation(workingDirectory);

            var output = new PSDataCollection<PSObject>();
            shell = PowerShell.Create();
            shell.Runspace = runspace;
            shell.Streams.Information.DataAdded += (_, args) => HandleInformation(shell.Streams.Information[args.Index]);
            shell.Streams.Warning.DataAdded += (_, args) => HandleWarning(shell.Streams.Warning[args.Index]);
            shell.Streams.Error.DataAdded += (_, args) => HandleError(shell.Streams.Error[args.Index]);
            output.DataAdded += (_, args) => HandleLine(ToText(output[args.Index]), "out");

            shell.AddCommand(scriptPath)
                .AddParameter("NoBrowser", new SwitchParameter(true));
            if (port.HasValue)
            {
                shell.AddParameter("Port", port.Value);
            }
            if (tenantId is not null)
            {
                shell.AddParameter("TenantId", tenantId);
            }
            if (setupRef is not null)
            {
                shell.AddParameter("ALM4DataverseRef", setupRef);
            }

            lock (_gate)
            {
                _shell = shell;
                _runspace = runspace;
            }

            shell.BeginInvoke<PSObject, PSObject>(
                null,
                output,
                null,
                result => CompleteInvocation(shell, result, completion, urlSource),
                null);
        }
        catch (Exception error)
        {
            DisposeHost(shell, runspace);
            lock (_gate)
            {
                if (ReferenceEquals(_completion, completion))
                {
                    _completion = null;
                    _running = false;
                }
            }
            completion.TrySetResult();
            if (error is SetupWorkerException)
            {
                throw;
            }
            throw new SetupWorkerException("The PowerShell setup host could not be started.", error);
        }

        string url;
        try
        {
            url = await urlSource.Task.WaitAsync(StartupTimeout, cancellationToken).ConfigureAwait(false);
        }
        catch (TimeoutException)
        {
            await StopHostedAsync(shell, runspace, completion.Task).ConfigureAwait(false);
            throw new SetupWorkerException("Setup did not print its local wizard URL within two minutes. Check the setup log in the selected folder.");
        }
        catch (OperationCanceledException)
        {
            await StopHostedAsync(shell, runspace, completion.Task).ConfigureAwait(false);
            throw;
        }
        catch (SetupWorkerException)
        {
            throw;
        }
        catch (Exception error)
        {
            await StopHostedAsync(shell, runspace, completion.Task).ConfigureAwait(false);
            throw new SetupWorkerException("Setup stopped before it started its local wizard.", error);
        }

        return new SetupStartResponse(
            Environment.ProcessId,
            url,
            provider,
            release.Version,
            scriptPath,
            workingDirectory);
    }

    public object GetStatus()
    {
        bool running;
        int? exitCode;
        string? url;
        string? setupVersion;
        string? provider;
        string? scriptPath;
        string? lastError;
        string? workingDirectory;
        lock (_gate)
        {
            running = _running;
            exitCode = running ? null : _exitCode;
            url = _url;
            setupVersion = _setupVersion;
            provider = _provider;
            scriptPath = _scriptPath;
            lastError = _lastError;
            workingDirectory = _workingDirectory;
        }

        JObject? handshake = null;
        string? handshakeError = null;
        if (!string.IsNullOrWhiteSpace(workingDirectory))
        {
            try
            {
                var path = Path.Combine(workingDirectory, ".alm4dataverse", "setup-host.json");
                if (File.Exists(path))
                {
                    using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                    using var reader = new StreamReader(stream);
                    handshake = JObject.Parse(reader.ReadToEnd());
                }
            }
            catch (Exception error)
            {
                handshakeError = error.Message;
            }
        }

        return new
        {
            running,
            exitCode,
            url,
            setupVersion,
            provider,
            scriptPath,
            lastError = handshakeError ?? lastError,
            handshake,
        };
    }

    public async Task StopAsync()
    {
        PowerShell? shell;
        Runspace? runspace;
        Task? completion;
        lock (_gate)
        {
            shell = _shell;
            runspace = _runspace;
            completion = _completion?.Task;
        }
        if (shell is null)
        {
            lock (_gate)
            {
                _running = false;
            }
            return;
        }

        await StopHostedAsync(shell, runspace, completion).ConfigureAwait(false);
    }

    private async Task StopHostedAsync(PowerShell? shell, Runspace? runspace, Task? completion)
    {
        if (shell is null)
        {
            return;
        }

        lock (_gate)
        {
            _stopping = true;
        }

        // Asking the setup host to shutdown releases its blocking WaitForAction call,
        // which lets the PowerShell pipeline unwind cleanly. Calling Stop first would
        // leave that managed wait running and block the pipeline indefinitely.
        var requested = await RequestShutdownAsync().ConfigureAwait(false);
        if (requested && completion is not null)
        {
            try
            {
                await completion.WaitAsync(TimeSpan.FromSeconds(15)).ConfigureAwait(false);
            }
            catch
            {
                // Fall through to a best-effort pipeline stop below.
            }
        }

        if (completion is { IsCompleted: false })
        {
            var stop = Task.Run(() =>
            {
                try
                {
                    shell.Stop();
                }
                catch
                {
                    // The runspace may already have completed or been disposed.
                }
            });
            try
            {
                await stop.WaitAsync(TimeSpan.FromSeconds(2)).ConfigureAwait(false);
            }
            catch
            {
                // A managed blocking call cannot be interrupted; leave the runspace alone.
            }
        }

        if (completion is null || completion.IsCompleted)
        {
            DisposeHost(shell, runspace);
        }
    }

    private async Task<bool> RequestShutdownAsync()
    {
        string? url;
        lock (_gate)
        {
            url = _url;
        }
        if (string.IsNullOrWhiteSpace(url) ||
            !Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            return false;
        }

        try
        {
            var shutdownUri = new UriBuilder(uri) { Path = "/api/shutdown" }.Uri;
            using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(3) };
            using var content = new StringContent("{}", System.Text.Encoding.UTF8, "application/json");
            using var response = await client.PostAsync(shutdownUri, content).ConfigureAwait(false);
            return response.IsSuccessStatusCode;
        }
        catch
        {
            return false;
        }
    }

    private void DisposeHost(PowerShell? shell, Runspace? runspace)
    {
        if (shell is not null)
        {
            lock (_gate)
            {
                if (ReferenceEquals(_shell, shell))
                {
                    _shell = null;
                    _runspace = null;
                    _completion = null;
                    _running = false;
                }
            }
        }

        try
        {
            shell?.Dispose();
        }
        catch
        {
            // Disposal must never mask a stopped setup.
        }
        try
        {
            runspace?.Dispose();
        }
        catch
        {
            // Disposal must never mask a stopped setup.
        }
    }

    private void CompleteInvocation(PowerShell shell, IAsyncResult result, TaskCompletionSource completion, TaskCompletionSource<string> urlSource)
    {
        int? exitCode;
        try
        {
            shell.EndInvoke(result);
            exitCode = shell.InvocationStateInfo.State switch
            {
                PSInvocationState.Completed when shell.HadErrors => 1,
                PSInvocationState.Completed => 0,
                PSInvocationState.Failed => 1,
                _ => null,
            };
        }
        catch (PipelineStoppedException)
        {
            exitCode = null;
        }
        catch (Exception error)
        {
            lock (_gate)
            {
                _lastError ??= error.Message;
            }
            exitCode = 1;
        }

        bool hasUrl;
        lock (_gate)
        {
            if (!ReferenceEquals(_completion, completion))
            {
                completion.TrySetResult();
                return;
            }
            if (_stopping)
            {
                exitCode = null;
                _lastError = null;
            }
            _exitCode = exitCode;
            _running = false;
            hasUrl = _url is not null;
        }

        if (!hasUrl)
        {
            urlSource.TrySetException(new SetupWorkerException(
                $"Setup exited before it started its local wizard (exit code {exitCode?.ToString() ?? "unknown"})."));
        }

        completion.TrySetResult();
    }

    private void HandleInformation(InformationRecord record)
    {
        if (record.MessageData is HostInformationMessage hostMessage)
        {
            HandleLine(hostMessage.Message, "info");
            return;
        }
        HandleLine(ToText(record.MessageData), "info");
    }

    private void HandleWarning(WarningRecord record)
    {
        HandleLine(record.Message, "warn");
    }

    private void HandleError(ErrorRecord record)
    {
        var text = ToText(record) ?? string.Empty;
        HandleLine(text, "err");
        lock (_gate)
        {
            _lastError ??= TokenPattern().Replace(AnsiEscape().Replace(text, string.Empty).Trim(), "token=REDACTED");
        }
    }

    private static string? ToText(object? value)
    {
        if (value is null)
        {
            return null;
        }
        if (value is PSObject psObject)
        {
            return ToText(psObject.BaseObject);
        }
        return value.ToString();
    }

    private void HandleLine(string? line, string stream)
    {
        if (line is null)
        {
            return;
        }

        var clean = AnsiEscape().Replace(line, string.Empty).TrimEnd();
        if (clean.Length == 0)
        {
            return;
        }

        var redacted = TokenPattern().Replace(clean, "token=REDACTED");
        lock (_gate)
        {
            while (_lastLines.Count >= MaximumRememberedLines)
            {
                _lastLines.Dequeue();
            }
            _lastLines.Enqueue(redacted);

            if (!string.IsNullOrWhiteSpace(_logPath))
            {
                try
                {
                    File.AppendAllText(_logPath, $"{DateTimeOffset.UtcNow:O} [{stream}] {redacted}{Environment.NewLine}");
                }
                catch
                {
                    // Logging must never stop setup.
                }
            }

            if (_url is null)
            {
                var match = SetupUrlLine().Match(clean);
                if (match.Success)
                {
                    _url = match.Groups["url"].Value;
                    _urlSource?.TrySetResult(_url);
                }
            }

            if (_lastError is null && clean.Contains("error", StringComparison.OrdinalIgnoreCase))
            {
                _lastError = redacted;
            }
        }
    }

    private static void ApplyProcessEnvironment(string workingDirectory)
    {
        Environment.SetEnvironmentVariable("PATH", BuildChildPath());
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (!string.IsNullOrWhiteSpace(home))
        {
            Environment.SetEnvironmentVariable("HOME", home);
            Environment.SetEnvironmentVariable("USERPROFILE", home);
        }
        Environment.CurrentDirectory = workingDirectory;
    }

    private static string BuildChildPath()
    {
        var entries = new List<string>();
        void Add(string? value)
        {
            if (string.IsNullOrWhiteSpace(value))
            {
                return;
            }
            foreach (var entry in value.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (!entries.Contains(entry, StringComparer.Ordinal))
                {
                    entries.Add(entry);
                }
            }
        }

        Add(Environment.GetEnvironmentVariable("PATH"));
        if (OperatingSystem.IsWindows())
        {
            Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell", "v1.0"));
            Add(Environment.GetFolderPath(Environment.SpecialFolder.System));
            Add(Environment.GetEnvironmentVariable("SystemRoot"));
            Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Git", "cmd"));
            Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "GitHub CLI"));
            Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Git", "cmd"));
            Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "GitHub CLI"));
        }
        else
        {
            foreach (var entry in new[] { "/usr/local/sbin", "/usr/local/bin", "/usr/sbin", "/usr/bin", "/sbin", "/bin", "/opt/homebrew/bin", "/var/lib/snapd/snap/bin" })
            {
                Add(entry);
            }
            var profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (!string.IsNullOrWhiteSpace(profile))
            {
                Add(Path.Combine(profile, ".local", "bin"));
                Add(Path.Combine(profile, "bin"));
            }
        }
        return string.Join(Path.PathSeparator, entries);
    }

    private static string? ValidateTenant(string? value)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return null;
        }
        if (Guid.TryParse(trimmed, out _) || TenantDomainPattern().IsMatch(trimmed))
        {
            return trimmed;
        }
        throw new SetupWorkerException("The tenant must be a GUID or a domain name such as contoso.onmicrosoft.com.");
    }

    private static string? ValidateRef(string? value)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return null;
        }
        if (!RefPattern().IsMatch(trimmed) ||
            trimmed.Contains("..", StringComparison.Ordinal) ||
            trimmed.Contains("@{", StringComparison.Ordinal) ||
            trimmed.EndsWith('/') ||
            trimmed.EndsWith('.'))
        {
            throw new SetupWorkerException("The ALM4Dataverse ref is not a valid branch, tag or commit.");
        }
        return trimmed;
    }

    private static int? ValidatePort(int? value)
    {
        if (!value.HasValue || value.Value == 0)
        {
            return null;
        }
        if (value.Value is < 1024 or > 65535)
        {
            throw new SetupWorkerException("The loopback port must be between 1024 and 65535, or left empty.");
        }
        return value;
    }

    public void Dispose()
    {
        PowerShell? shell;
        Runspace? runspace;
        lock (_gate)
        {
            shell = _shell;
            runspace = _runspace;
        }
        if (shell is not null)
        {
            try
            {
                shell.Stop();
            }
            catch
            {
                // The runspace may already have completed.
            }
        }
        DisposeHost(shell, runspace);
    }
}
