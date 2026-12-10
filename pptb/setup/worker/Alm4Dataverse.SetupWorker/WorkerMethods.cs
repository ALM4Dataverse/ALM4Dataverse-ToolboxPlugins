using System.Collections;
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

    [JsonRpcMethod("release/resolve")]
    public async Task<ReleaseInfo> ResolveReleaseAsync(string provider, string? tag = null, CancellationToken cancellationToken = default)
    {
        return await _resolver.ResolveAsync(NormalizeProvider(provider), tag, cancellationToken).ConfigureAwait(false);
    }

    [JsonRpcMethod("shared-source/list-refs")]
    public async Task<IReadOnlyList<ReleaseOption>> ListSharedRefsAsync(
        string provider,
        string repository,
        string? organization = null,
        string? project = null,
        string? tenantId = null,
        string? setupScriptPath = null,
        CancellationToken cancellationToken = default)
    {
        var normalizedProvider = NormalizeProvider(provider);
        if (normalizedProvider == "github")
        {
            return await _resolver.ListSharedReleasesAsync(repository, cancellationToken).ConfigureAwait(false);
        }

        var normalizedRepository = SetupLauncher.ValidateRepositoryPart(repository, "shared repository")
            ?? throw new SetupWorkerException("Enter a shared Azure DevOps repository.");
        var normalizedOrganization = SetupLauncher.ValidateRepositoryPart(organization, "organization")
            ?? throw new SetupWorkerException("Azure DevOps organization and project context is required to list repository refs.");
        var normalizedProject = SetupLauncher.ValidateRepositoryPart(project, "project")
            ?? throw new SetupWorkerException("Azure DevOps organization and project context is required to list repository refs.");
        var normalizedTenantId = SetupLauncher.ValidateTenant(tenantId);
        var workspace = GetLauncherWorkspace(
            normalizedProvider,
            organization: normalizedOrganization,
            project: normalizedProject,
            repositoryName: normalizedRepository,
            launcherMode: "refs");
        var (_, scriptPath) = await ResolveScriptAsync(
            normalizedProvider,
            workspace,
            releaseTag: null,
            setupScriptPath: setupScriptPath,
            cancellationToken: cancellationToken).ConfigureAwait(false);
        var stateDirectory = Path.Combine(workspace, ".alm4dataverse");
        Directory.CreateDirectory(stateDirectory);
        var resultPath = Path.Combine(stateDirectory, $"shared-refs-{Guid.NewGuid():N}.json");

        try
        {
            await RunLauncherOperationAsync(
                scriptPath,
                workspace,
                normalizedTenantId,
                resultPath,
                cancellationToken,
                launcherMode: "ListSharedRefs",
                organization: normalizedOrganization,
                project: normalizedProject,
                sharedRepository: normalizedRepository).ConfigureAwait(false);

            if (!File.Exists(resultPath))
            {
                throw new SetupWorkerException(
                    "The Azure DevOps setup script did not return repository refs. Update to a setup release that supports Azure Repos version selection.");
            }

            var json = await File.ReadAllTextAsync(resultPath, cancellationToken).ConfigureAwait(false);
            var result = JObject.Parse(json);
            if (!string.Equals(result.Value<string>("operation"), "ListSharedRefs", StringComparison.Ordinal) ||
                !string.Equals(result.Value<string>("provider"), "azdo", StringComparison.Ordinal))
            {
                throw new SetupWorkerException("The Azure DevOps setup script returned an invalid refs response.");
            }
            if (!result.Value<bool?>("signedIn").GetValueOrDefault())
            {
                throw new SetupWorkerException("Sign in to Azure DevOps before browsing shared repository versions.");
            }
            var error = result.Value<string>("error");
            if (!string.IsNullOrWhiteSpace(error))
            {
                throw new SetupWorkerException($"Could not list Azure Repos refs: {error}");
            }
            if (result["refs"] is not JArray refs)
            {
                throw new SetupWorkerException("The Azure DevOps setup script returned no refs list.");
            }

            return refs.ToObject<List<ReleaseOption>>() ?? [];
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

    [JsonRpcMethod("shared-source/read-config")]
    public Task<SharedSourceConfiguration> ReadSharedSourceConfigurationAsync(
        string workingDirectory,
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (string.IsNullOrWhiteSpace(workingDirectory))
        {
            throw new SetupWorkerException("Choose the folder whose alm-config.psd1 should be read.");
        }
        string normalizedDirectory;
        try
        {
            normalizedDirectory = Path.GetFullPath(workingDirectory.Trim());
        }
        catch (Exception error) when (error is ArgumentException or NotSupportedException or PathTooLongException)
        {
            throw new SetupWorkerException("The selected working folder path is not valid.", error);
        }
        if (!Directory.Exists(normalizedDirectory))
        {
            throw new SetupWorkerException("The selected working folder does not exist.");
        }

        var configPath = Path.Combine(normalizedDirectory, "alm-config.psd1");
        var (targetOrganization, targetProject) = ReadAzureDevOpsTargetContext(normalizedDirectory);
        try
        {
            _ = File.GetAttributes(configPath);
        }
        catch (FileNotFoundException)
        {
            return Task.FromResult(new SharedSourceConfiguration(false, null, null, null, targetOrganization, targetProject));
        }
        catch (DirectoryNotFoundException)
        {
            return Task.FromResult(new SharedSourceConfiguration(false, null, null, null, targetOrganization, targetProject));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            throw new SetupWorkerException("The folder's alm-config.psd1 could not be accessed.", error);
        }

        using var runspace = RunspaceFactory.CreateRunspace(InitialSessionState.CreateDefault());
        runspace.Open();
        using var shell = PowerShell.Create();
        shell.Runspace = runspace;
        shell.AddCommand("Import-PowerShellDataFile")
            .AddParameter("LiteralPath", configPath)
            .AddParameter("ErrorAction", ActionPreference.Stop);
        var output = shell.Invoke();
        if (shell.HadErrors)
        {
            var message = string.Join(
                Environment.NewLine,
                shell.Streams.Error.Select(error => error.ToString()).Where(line => !string.IsNullOrWhiteSpace(line)));
            throw new SetupWorkerException(
                string.IsNullOrWhiteSpace(message)
                    ? "The folder's alm-config.psd1 could not be read."
                    : $"The folder's alm-config.psd1 could not be read: {message}");
        }
        if (output.Count != 1 || output[0].BaseObject is not IDictionary configuration)
        {
            throw new SetupWorkerException("The folder's alm-config.psd1 did not contain a valid configuration table.");
        }

        return Task.FromResult(new SharedSourceConfiguration(
            true,
            ReadOptionalConfigurationString(configuration, "provider"),
            ReadOptionalConfigurationString(configuration, "repository"),
            ReadOptionalConfigurationString(configuration, "ref"),
            targetOrganization,
            targetProject));
    }

    [JsonRpcMethod("setup/start")]
    public async Task<SetupStartResponse> StartSetupAsync(
        string provider,
        string workingDirectory,
        string? tenantId = null,
        string? preferredUsername = null,
        bool switchAccount = false,
        string? @ref = null,
        int? port = null,
        string? releaseTag = null,
        string? setupScriptPath = null,
        string? launcherMode = null,
        string? repositoryFullName = null,
        string? organization = null,
        string? project = null,
        string? repositoryName = null,
        string? sharedRepository = null,
        string? sharedRepositoryRef = null,
        string? sharedRepositoryProvider = null,
        bool newRepository = false,
        bool dashboard = false,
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
            @ref,
            port,
            releaseTag,
            setupScriptPath,
            normalizedMode,
            repositoryFullName,
            organization,
            project,
            repositoryName,
            sharedRepository,
            sharedRepositoryRef,
            sharedRepositoryProvider,
            newRepository,
            Dashboard: dashboard);
        var normalizedWorkingDirectory = ResolveWorkingDirectory(request);

        var (release, scriptPath) = await ResolveScriptAsync(
            normalizedProvider,
            normalizedWorkingDirectory,
            request.ReleaseTag,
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
        string? releaseTag = null,
        string? setupScriptPath = null,
        CancellationToken cancellationToken = default)
    {
        var normalizedProvider = NormalizeProvider(provider);
        var workspace = GetLauncherWorkspace(normalizedProvider, launcherMode: "list");
        var (_, scriptPath) = await ResolveScriptAsync(
            normalizedProvider,
            workspace,
            releaseTag,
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
        string? releaseTag = null,
        string? setupScriptPath = null,
        CancellationToken cancellationToken = default)
    {
        var normalizedProvider = NormalizeProvider(provider);
        var workspace = GetLauncherWorkspace(normalizedProvider, launcherMode: "prerequisites");
        var (release, scriptPath) = await ResolveScriptAsync(
            normalizedProvider,
            workspace,
            releaseTag,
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
        string? releaseTag,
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

        await NotifyAsync("setup/progress", new { stage = "release", message = "Resolving the latest ALM4Dataverse release…" }, cancellationToken).ConfigureAwait(false);
        var release = await _resolver.ResolveAsync(provider, releaseTag, cancellationToken).ConfigureAwait(false);

        await NotifyAsync("setup/progress", new { stage = "download", message = $"Downloading ALM4Dataverse {release.Version} setup script…" }, cancellationToken).ConfigureAwait(false);
        var scriptPath = await _resolver.DownloadAndVerifyAsync(release, workingDirectory, cancellationToken).ConfigureAwait(false);

        await NotifyAsync("setup/progress", new { stage = "verify", message = "Verified the setup script SHA-256." }, cancellationToken).ConfigureAwait(false);
        return (release, scriptPath);
    }

    private static async Task RunLauncherOperationAsync(
        string scriptPath,
        string workingDirectory,
        string? tenantId,
        string resultPath,
        CancellationToken cancellationToken,
        string launcherMode = "ListRepositories",
        string? organization = null,
        string? project = null,
        string? sharedRepository = null,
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
        if (!string.IsNullOrWhiteSpace(organization))
        {
            shell.AddParameter("OrganizationName", organization);
        }
        if (!string.IsNullOrWhiteSpace(project))
        {
            shell.AddParameter("ProjectName", project);
        }
        if (!string.IsNullOrWhiteSpace(sharedRepository))
        {
            shell.AddParameter("SharedRepository", sharedRepository);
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

    private static string? ReadOptionalConfigurationString(IDictionary configuration, string key)
    {
        if (!configuration.Contains(key) || configuration[key] is null)
        {
            return null;
        }
        if (configuration[key] is string value)
        {
            return value;
        }
        throw new SetupWorkerException($"The '{key}' setting in alm-config.psd1 must be a string or null.");
    }

    private static (string? Organization, string? Project) ReadAzureDevOpsTargetContext(string workingDirectory)
    {
        try
        {
            var dotGitPath = Path.Combine(workingDirectory, ".git");
            string gitDirectory;
            if (Directory.Exists(dotGitPath))
            {
                gitDirectory = dotGitPath;
            }
            else if (File.Exists(dotGitPath))
            {
                var gitDirectoryMatch = Regex.Match(
                    File.ReadAllText(dotGitPath),
                    @"^\s*gitdir:\s*(?<path>.+?)\s*$",
                    RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
                if (!gitDirectoryMatch.Success)
                {
                    return (null, null);
                }
                var gitDirectoryPath = gitDirectoryMatch.Groups["path"].Value;
                gitDirectory = Path.GetFullPath(
                    Path.IsPathRooted(gitDirectoryPath) ? gitDirectoryPath : Path.Combine(workingDirectory, gitDirectoryPath));
            }
            else
            {
                return (null, null);
            }

            var remote = ReadGitOriginUrl(Path.Combine(gitDirectory, "config"));
            if (remote is null)
            {
                var commonDirectoryPath = Path.Combine(gitDirectory, "commondir");
                if (File.Exists(commonDirectoryPath))
                {
                    var commonDirectory = File.ReadAllText(commonDirectoryPath).Trim();
                    var resolvedCommonDirectory = Path.GetFullPath(
                        Path.IsPathRooted(commonDirectory) ? commonDirectory : Path.Combine(gitDirectory, commonDirectory));
                    remote = ReadGitOriginUrl(Path.Combine(resolvedCommonDirectory, "config"));
                }
            }
            if (remote is null)
            {
                return (null, null);
            }

            var azureUrl = Regex.Match(
                remote,
                @"^https://(?:[^/@]+@)?dev\.azure\.com/([^/]+)/([^/]+)/_git/[^/]+/?$",
                RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
            if (azureUrl.Success)
            {
                return (Uri.UnescapeDataString(azureUrl.Groups[1].Value), Uri.UnescapeDataString(azureUrl.Groups[2].Value));
            }

            var visualStudioUrl = Regex.Match(
                remote,
                @"^https://([^.\/]+)\.visualstudio\.com/(?:[^/]+/)?([^/]+)/_git/[^/]+/?$",
                RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
            if (visualStudioUrl.Success)
            {
                return (Uri.UnescapeDataString(visualStudioUrl.Groups[1].Value), Uri.UnescapeDataString(visualStudioUrl.Groups[2].Value));
            }

            var sshUrl = Regex.Match(
                remote,
                @"^(?:[^@]+@)?ssh\.dev\.azure\.com:v3/([^/]+)/([^/]+)/[^/]+/?$",
                RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
            return sshUrl.Success
                ? (Uri.UnescapeDataString(sshUrl.Groups[1].Value), Uri.UnescapeDataString(sshUrl.Groups[2].Value))
                : (null, null);
        }
        catch (InvalidOperationException)
        {
            return (null, null);
        }
        catch (IOException)
        {
            return (null, null);
        }
        catch (UnauthorizedAccessException)
        {
            return (null, null);
        }
        catch (ArgumentException)
        {
            return (null, null);
        }
        catch (NotSupportedException)
        {
            return (null, null);
        }
    }

    private static string? ReadGitOriginUrl(string configurationPath)
    {
        if (!File.Exists(configurationPath))
        {
            return null;
        }

        var inOriginSection = false;
        foreach (var line in File.ReadLines(configurationPath))
        {
            var section = Regex.Match(line, @"^\s*\[\s*remote(?:\s+""origin""|\.origin)\s*\]\s*$", RegexOptions.IgnoreCase);
            if (line.TrimStart().StartsWith("[", StringComparison.Ordinal))
            {
                inOriginSection = section.Success;
                continue;
            }
            if (!inOriginSection)
            {
                continue;
            }

            var url = Regex.Match(line, @"^\s*url\s*=\s*(?<value>.*?)\s*$", RegexOptions.IgnoreCase);
            if (!url.Success)
            {
                continue;
            }

            var value = url.Groups["value"].Value.Trim();
            if (value.Length >= 2 && value[0] == '"' && value[^1] == '"')
            {
                value = value[1..^1].Replace("\\\"", "\"", StringComparison.Ordinal)
                    .Replace("\\\\", "\\", StringComparison.Ordinal);
            }
            return value;
        }
        return null;
    }

    public void Dispose()
    {
        _launcher.Dispose();
    }
}
