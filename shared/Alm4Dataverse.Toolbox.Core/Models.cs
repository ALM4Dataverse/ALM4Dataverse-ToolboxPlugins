using System;
using System.Collections.Generic;
using Newtonsoft.Json;

namespace Alm4Dataverse.Toolbox
{
    public static class Providers
    {
        public const string GitHub = "github";
        public const string AzureDevOps = "azdo";

        public static bool IsKnown(string? value)
        {
            return string.Equals(value, GitHub, StringComparison.Ordinal) ||
                   string.Equals(value, AzureDevOps, StringComparison.Ordinal);
        }
    }

    public static class TargetKinds
    {
        public const string Folder = "folder";
        public const string Repository = "repository";
        public const string NewRepository = "newRepository";
        public const string CreateSharedRepository = "createSharedRepository";
        public const string UpdateSharedRepository = "updateSharedRepository";
    }

    public static class SavedTargetKinds
    {
        public const string Folder = "folder";
        public const string Repository = "repository";
    }

    public sealed class SetupWorkerException : Exception
    {
        public SetupWorkerException(string message) : base(message)
        {
        }

        public SetupWorkerException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }

    public sealed record ReleaseInfo(
        [property: JsonProperty("version")] string Version,
        [property: JsonProperty("tag")] string Tag,
        [property: JsonProperty("provider")] string Provider,
        [property: JsonProperty("assetName")] string AssetName,
        [property: JsonProperty("assetUrl")] string AssetUrl,
        [property: JsonProperty("sha256")] string Sha256,
        [property: JsonProperty("publishedAt")] string? PublishedAt);

    public sealed record SetupStartRequest(
        [property: JsonProperty("provider")] string Provider,
        [property: JsonProperty("workingDirectory")] string WorkingDirectory,
        [property: JsonProperty("tenantId")] string? TenantId = null,
        [property: JsonProperty("preferredUsername")] string? PreferredUsername = null,
        [property: JsonProperty("switchAccount")] bool SwitchAccount = false,
        [property: JsonProperty("port")] int? Port = null,
        [property: JsonProperty("setupScriptPath")] string? SetupScriptPath = null,
        [property: JsonProperty("launcherMode")] string? LauncherMode = null,
        [property: JsonProperty("repositoryFullName")] string? RepositoryFullName = null,
        [property: JsonProperty("organization")] string? Organization = null,
        [property: JsonProperty("project")] string? Project = null,
        [property: JsonProperty("repositoryName")] string? RepositoryName = null,
        [property: JsonProperty("newRepository")] bool NewRepository = false,
        [property: JsonProperty("launcherResultPath")] string? LauncherResultPath = null,
        [property: JsonProperty("dashboard")] bool Dashboard = false,
        [property: JsonProperty("createSharedRepositoryOnly")] bool CreateSharedRepositoryOnly = false,
        [property: JsonProperty("sharedRepositoryOnly")] bool SharedRepositoryOnly = false);

    public sealed record SetupStartResponse(
        [property: JsonProperty("pid")] int Pid,
        [property: JsonProperty("url")] string Url,
        [property: JsonProperty("provider")] string Provider,
        [property: JsonProperty("setupVersion")] string SetupVersion,
        [property: JsonProperty("scriptPath")] string ScriptPath,
        [property: JsonProperty("workingDirectory")] string WorkingDirectory);

    public sealed class RepositorySummary
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("name")]
        public string Name { get; set; } = string.Empty;

        [JsonProperty("organization")]
        public string? Organization { get; set; }

        [JsonProperty("project")]
        public string? Project { get; set; }

        [JsonProperty("repository")]
        public string Repository { get; set; } = string.Empty;

        [JsonProperty("defaultBranch")]
        public string? DefaultBranch { get; set; }

        [JsonProperty("webUrl")]
        public string? WebUrl { get; set; }
    }

    public sealed class LauncherOperationResult
    {
        [JsonProperty("schemaVersion")]
        public int SchemaVersion { get; set; }

        [JsonProperty("product")]
        public string Product { get; set; } = string.Empty;

        [JsonProperty("operation")]
        public string Operation { get; set; } = string.Empty;

        [JsonProperty("provider")]
        public string Provider { get; set; } = string.Empty;

        [JsonProperty("signedIn")]
        public bool SignedIn { get; set; }

        [JsonProperty("account")]
        public string? Account { get; set; }

        [JsonProperty("repositories")]
        public List<RepositorySummary> Repositories { get; set; } = new List<RepositorySummary>();

        [JsonProperty("error")]
        public string? Error { get; set; }
    }

    public sealed class SetupPrerequisite
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("name")]
        public string Name { get; set; } = string.Empty;

        [JsonProperty("command")]
        public string Command { get; set; } = string.Empty;

        [JsonProperty("present")]
        public bool Present { get; set; }

        [JsonProperty("setupWillInstall")]
        public bool SetupWillInstall { get; set; }
    }

    public sealed class SetupPrerequisiteCheck
    {
        [JsonProperty("schemaVersion")]
        public int SchemaVersion { get; set; }

        [JsonProperty("product")]
        public string Product { get; set; } = string.Empty;

        [JsonProperty("operation")]
        public string Operation { get; set; } = string.Empty;

        [JsonProperty("provider")]
        public string Provider { get; set; } = string.Empty;

        [JsonProperty("setupVersion")]
        public string SetupVersion { get; set; } = string.Empty;

        [JsonProperty("setupReleaseTag")]
        public string SetupReleaseTag { get; set; } = string.Empty;

        [JsonProperty("prerequisites")]
        public List<SetupPrerequisite> Prerequisites { get; set; } = new List<SetupPrerequisite>();
    }

    public sealed class SavedTarget
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("kind")]
        public string Kind { get; set; } = SavedTargetKinds.Folder;

        [JsonProperty("provider")]
        public string Provider { get; set; } = Providers.GitHub;

        [JsonProperty("label")]
        public string Label { get; set; } = string.Empty;

        [JsonProperty("workingDirectory")]
        public string? WorkingDirectory { get; set; }

        [JsonProperty("repository")]
        public RepositorySummary? Repository { get; set; }

        [JsonProperty("favorite")]
        public bool Favorite { get; set; }

        [JsonProperty("lastUsedAt")]
        public string LastUsedAt { get; set; } = DateTimeOffset.UtcNow.ToString("o");
    }

    public sealed class LastPlan
    {
        [JsonProperty("provider")]
        public string Provider { get; set; } = Providers.GitHub;

        [JsonProperty("workingDirectory")]
        public string WorkingDirectory { get; set; } = string.Empty;

        [JsonProperty("tenantId")]
        public string TenantId { get; set; } = string.Empty;
    }

    public sealed class SettingValue
    {
        public string Key { get; set; } = string.Empty;

        public string Value { get; set; } = string.Empty;
    }

    /// <summary>
    /// The settings persisted through XrmToolBox's SettingsManager. Values that the
    /// React UI stores through the generic settings API are held as JSON strings so
    /// the web tool can keep its existing settings contract.
    /// </summary>
    public sealed class PluginSettings
    {
        public string? WorkerConsentAcknowledgedVersion { get; set; }

        public List<SavedTarget> SavedTargets { get; set; } = new List<SavedTarget>();

        public LastPlan? LastPlan { get; set; }

        public string? LocalSetupScriptPath { get; set; }

        public List<SettingValue> LocalSetupScripts { get; set; } = new List<SettingValue>();

        public string? WorkerNuGetSource { get; set; }

        public List<SettingValue> AdditionalSettings { get; set; } = new List<SettingValue>();
    }
}
