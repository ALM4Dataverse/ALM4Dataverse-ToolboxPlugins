using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Xml.Linq;
using Alm4Dataverse.Toolbox;
using Newtonsoft.Json.Linq;

namespace Alm4Dataverse.XrmToolBox.Worker
{
    internal sealed class WorkerInstallProgress
    {
        public WorkerInstallProgress(string message, double? percent = null)
        {
            Message = message;
            Percent = percent;
        }

        public string Message { get; }

        public double? Percent { get; }
    }

    /// <summary>
    /// Resolves and caches the released .NET 10 setup worker package. The package
    /// is the same NuGet tool used by Power Platform ToolBox, including its bundled
    /// PowerShell SDK and modules.
    /// </summary>
    internal sealed class WorkerPackageInstaller
    {
        private const string DefaultNuGetSource = "https://api.nuget.org/v3/index.json";
        private const string WorkerSourceEnvironmentVariable = "ALM4D_WORKER_NUGET_SOURCE";
        private static readonly HttpClient Http = CreateHttpClient();
        private readonly SemaphoreSlim _installGate = new SemaphoreSlim(1, 1);
        private readonly Action<string>? _log;

        public WorkerPackageInstaller(Action<string>? log = null)
        {
            _log = log;
        }

        public static string PackageId { get; private set; } = "Alm4Dataverse.PowerPlatformToolBox.SetupWorker";

        public static string PackageVersion { get; private set; } = "0.0.0";

        public static string TargetFramework { get; private set; } = "net10.0";

        public static string CommandName { get; private set; } = "alm4d-setup-worker";

        public string CurrentSource
        {
            get
            {
                var environment = Environment.GetEnvironmentVariable(WorkerSourceEnvironmentVariable);
                if (!string.IsNullOrWhiteSpace(environment))
                {
                    return environment.Trim();
                }
                return DefaultNuGetSource;
            }
        }

        public static void LoadConfiguration()
        {
            using var stream = Assembly.GetExecutingAssembly()
                .GetManifestResourceStream("Alm4Dataverse.XrmToolBox.pptb.config.json");
            if (stream == null)
            {
                throw new SetupWorkerException("The embedded setup worker configuration is missing.");
            }
            using var reader = new StreamReader(stream);
            var config = JObject.Parse(reader.ReadToEnd());
            var worker = config["workers"]?["setup"] as JObject;
            if (worker == null)
            {
                throw new SetupWorkerException("The embedded setup worker configuration is invalid.");
            }

            PackageId = worker.Value<string>("packageId") ?? PackageId;
            PackageVersion = worker.Value<string>("packageVersion") ?? PackageVersion;
            CommandName = worker.Value<string>("command") ?? CommandName;
            TargetFramework = worker["dotnet"]?.Value<string>("targetFramework") ?? TargetFramework;
        }

        public async Task<string> EnsureWorkerAsync(
            string? configuredSource,
            IProgress<WorkerInstallProgress>? progress,
            CancellationToken cancellationToken)
        {
            await _installGate.WaitAsync(cancellationToken).ConfigureAwait(false);
            try
            {
                var source = ResolveSource(configuredSource);
                var version = PackageVersion;
                var root = GetCacheRoot(PackageId, version);
                var markerPath = Path.Combine(root, "installed.json");

                if (File.Exists(markerPath))
                {
                    try
                    {
                        var marker = JObject.Parse(File.ReadAllText(markerPath));
                        var installedEntryPoint = marker.Value<string>("entryPoint");
                        var installedSource = marker.Value<string>("source");
                        var installedVersion = marker.Value<string>("version");
                        if (!string.IsNullOrWhiteSpace(installedEntryPoint) &&
                            File.Exists(installedEntryPoint) &&
                            string.Equals(installedVersion, version, StringComparison.Ordinal) &&
                            string.Equals(installedSource, source, StringComparison.OrdinalIgnoreCase))
                        {
                            return installedEntryPoint!;
                        }
                    }
                    catch
                    {
                        // A corrupt marker triggers a clean reinstall.
                    }
                }

                progress?.Report(new WorkerInstallProgress(
                    $"Downloading the ALM4Dataverse setup worker {version} from {(IsLocalSource(source) ? "the configured local feed" : "NuGet")}."));

                var downloadUri = await ResolveDownloadUriAsync(source, PackageId, version, cancellationToken)
                    .ConfigureAwait(false);
                var temporaryRoot = Path.Combine(Path.GetTempPath(), "ALM4Dataverse", "worker-install", Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(temporaryRoot);
                var packagePath = Path.Combine(temporaryRoot, $"{PackageId}.{version}.nupkg");
                var extractPath = Path.Combine(temporaryRoot, "extract");

                try
                {
                    await DownloadAsync(downloadUri, packagePath, progress, cancellationToken).ConfigureAwait(false);
                    ValidatePackage(packagePath, PackageId, version);
                    ZipFile.ExtractToDirectory(packagePath, extractPath);

                    var tool = FindDotnetTool(extractPath, TargetFramework);
                    if (tool == null)
                    {
                        throw new SetupWorkerException(
                            "The setup worker package does not contain the expected .NET tool entry point.");
                    }
                    var workerDirectory = Path.GetDirectoryName(tool.Value.EntryPointPath);
                    if (workerDirectory == null ||
                        !Directory.Exists(Path.Combine(workerDirectory, "Modules")) ||
                        !Directory.Exists(Path.Combine(workerDirectory, "runtimes")))
                    {
                        throw new SetupWorkerException(
                            "The setup worker package is missing its bundled PowerShell modules.");
                    }

                    var finalDirectory = GetWorkerDirectory(PackageId, version);
                    if (Directory.Exists(finalDirectory))
                    {
                        Directory.Delete(finalDirectory, true);
                    }
                    Directory.CreateDirectory(Path.GetDirectoryName(finalDirectory)!);
                    Directory.Move(workerDirectory, finalDirectory);

                    var finalEntryPoint = Path.Combine(finalDirectory, tool.Value.EntryPoint);
                    if (!File.Exists(finalEntryPoint))
                    {
                        throw new SetupWorkerException("The setup worker executable was not installed correctly.");
                    }

                    var marker = new JObject
                    {
                        ["packageId"] = PackageId,
                        ["version"] = version,
                        ["source"] = source,
                        ["entryPoint"] = finalEntryPoint,
                        ["installedAt"] = DateTimeOffset.UtcNow.ToString("o"),
                    };
                    File.WriteAllText(markerPath, marker.ToString(), new UTF8Encoding(false));
                    progress?.Report(new WorkerInstallProgress($"Setup worker {version} is ready."));
                    return finalEntryPoint;
                }
                finally
                {
                    try
                    {
                        if (Directory.Exists(temporaryRoot))
                        {
                            Directory.Delete(temporaryRoot, true);
                        }
                    }
                    catch
                    {
                        // Best effort.
                    }
                }
            }
            finally
            {
                _installGate.Release();
            }
        }

        public static string GetWorkerRoot()
        {
            var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (string.IsNullOrWhiteSpace(local))
            {
                local = Path.GetTempPath();
            }
            return Path.Combine(local, "ALM4Dataverse", "Toolbox", "workers");
        }

        public static void ClearCache()
        {
            var root = GetWorkerRoot();
            if (Directory.Exists(root))
            {
                Directory.Delete(root, true);
            }
        }

        private static string GetCacheRoot(string packageId, string version)
        {
            return GetWorkerDirectory(packageId, version);
        }

        private static string GetWorkerDirectory(string packageId, string version)
        {
            return Path.Combine(GetWorkerRoot(), packageId, version);
        }

        private static string ResolveSource(string? configuredSource)
        {
            var environment = Environment.GetEnvironmentVariable(WorkerSourceEnvironmentVariable);
            if (!string.IsNullOrWhiteSpace(environment))
            {
                return environment.Trim();
            }
            if (!string.IsNullOrWhiteSpace(configuredSource))
            {
                return configuredSource.Trim();
            }
            return DefaultNuGetSource;
        }

        private static bool IsLocalSource(string source)
        {
            return source.StartsWith("file:", StringComparison.OrdinalIgnoreCase) ||
                   (!source.StartsWith("http:", StringComparison.OrdinalIgnoreCase) &&
                    !source.StartsWith("https:", StringComparison.OrdinalIgnoreCase));
        }

        private static async Task<Uri> ResolveDownloadUriAsync(
            string source,
            string packageId,
            string version,
            CancellationToken cancellationToken)
        {
            if (IsLocalSource(source))
            {
                var path = source.StartsWith("file:", StringComparison.OrdinalIgnoreCase)
                    ? new Uri(source).LocalPath
                    : source;
                if (File.Exists(path) && string.Equals(Path.GetExtension(path), ".nupkg", StringComparison.OrdinalIgnoreCase))
                {
                    return new Uri(Path.GetFullPath(path));
                }
                if (Directory.Exists(path))
                {
                    var candidates = new[]
                    {
                        Path.Combine(path, $"{packageId}.{version}.nupkg"),
                        Path.Combine(path, packageId, version, $"{packageId}.{version}.nupkg"),
                        Path.Combine(path, packageId, $"{packageId}.{version}.nupkg"),
                    };
                    foreach (var candidate in candidates)
                    {
                        if (File.Exists(candidate))
                        {
                            return new Uri(Path.GetFullPath(candidate));
                        }
                    }
                    var match = Directory
                        .EnumerateFiles(path, "*.nupkg", SearchOption.AllDirectories)
                        .FirstOrDefault(file =>
                            string.Equals(
                                Path.GetFileName(file),
                                $"{packageId}.{version}.nupkg",
                                StringComparison.OrdinalIgnoreCase));
                    if (match != null)
                    {
                        return new Uri(Path.GetFullPath(match));
                    }
                }
                throw new SetupWorkerException(
                    $"The setup worker package {packageId} {version} was not found in '{source}'.");
            }

            if (source.EndsWith(".nupkg", StringComparison.OrdinalIgnoreCase))
            {
                return new Uri(source);
            }

            var packageBase = source.TrimEnd('/');
            if (!packageBase.EndsWith("/v3-flatcontainer", StringComparison.OrdinalIgnoreCase))
            {
                using var response = await Http.GetAsync(packageBase, cancellationToken).ConfigureAwait(false);
                if (!response.IsSuccessStatusCode)
                {
                    throw new SetupWorkerException(
                        $"The configured NuGet source returned {(int)response.StatusCode}. Use a NuGet v3 service index or a local feed folder.");
                }
                var json = JObject.Parse(await response.Content.ReadAsStringAsync().ConfigureAwait(false));
                var resource = (json["resources"] as JArray)?
                    .OfType<JObject>()
                    .FirstOrDefault(item =>
                        (item.Value<string>("@type") ?? string.Empty)
                        .StartsWith("PackageBaseAddress/3.0.0", StringComparison.OrdinalIgnoreCase));
                var baseAddress = resource?.Value<string>("@id");
                if (string.IsNullOrWhiteSpace(baseAddress))
                {
                    throw new SetupWorkerException(
                        "The configured NuGet source does not expose PackageBaseAddress/3.0.0. Use a NuGet v3 feed or a local feed folder.");
                }
                packageBase = baseAddress!.TrimEnd('/');
            }

            var id = packageId.ToLowerInvariant();
            var normalizedVersion = version.ToLowerInvariant();
            return new Uri($"{packageBase}/{id}/{normalizedVersion}/{id}.{normalizedVersion}.nupkg");
        }

        private static async Task DownloadAsync(
            Uri uri,
            string destination,
            IProgress<WorkerInstallProgress>? progress,
            CancellationToken cancellationToken)
        {
            if (uri.IsFile)
            {
                File.Copy(uri.LocalPath, destination, true);
                return;
            }

            using var response = await Http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, cancellationToken)
                .ConfigureAwait(false);
            if (!response.IsSuccessStatusCode)
            {
                throw new SetupWorkerException(
                    $"The setup worker package could not be downloaded (HTTP {(int)response.StatusCode}).");
            }

            var total = response.Content.Headers.ContentLength;
            using var source = await response.Content.ReadAsStreamAsync().ConfigureAwait(false);
            using var target = new FileStream(destination, FileMode.Create, FileAccess.Write, FileShare.None, 81920, true);
            var buffer = new byte[81920];
            long copied = 0;
            int read;
            while ((read = await source.ReadAsync(buffer, 0, buffer.Length, cancellationToken).ConfigureAwait(false)) > 0)
            {
                await target.WriteAsync(buffer, 0, read, cancellationToken).ConfigureAwait(false);
                copied += read;
                if (total.HasValue && total.Value > 0)
                {
                    progress?.Report(new WorkerInstallProgress(
                        $"Downloading the setup worker ({copied * 100 / total.Value}%).",
                        copied * 100.0 / total.Value));
                }
            }
        }

        private static void ValidatePackage(string packagePath, string expectedId, string expectedVersion)
        {
            using var archive = ZipFile.OpenRead(packagePath);
            var nuspecEntry = archive.Entries.FirstOrDefault(entry =>
                entry.FullName.EndsWith(".nuspec", StringComparison.OrdinalIgnoreCase));
            if (nuspecEntry == null)
            {
                throw new SetupWorkerException("The setup worker package does not contain a nuspec.");
            }

            using var stream = nuspecEntry.Open();
            var document = XDocument.Load(stream);
            var id = document.Descendants().FirstOrDefault(element => element.Name.LocalName == "id")?.Value;
            var version = document.Descendants().FirstOrDefault(element => element.Name.LocalName == "version")?.Value;
            if (!string.Equals(id, expectedId, StringComparison.OrdinalIgnoreCase))
            {
                throw new SetupWorkerException("The setup worker package has an unexpected package id.");
            }
            if (!string.Equals(version, expectedVersion, StringComparison.OrdinalIgnoreCase))
            {
                throw new SetupWorkerException("The setup worker package has an unexpected version.");
            }
        }

        private static (string EntryPoint, string EntryPointPath)? FindDotnetTool(string extractPath, string targetFramework)
        {
            var settings = Directory.EnumerateFiles(extractPath, "DotnetToolSettings.xml", SearchOption.AllDirectories)
                .FirstOrDefault(file => file.IndexOf(
                    Path.DirectorySeparatorChar + targetFramework + Path.DirectorySeparatorChar,
                    StringComparison.OrdinalIgnoreCase) >= 0);
            if (settings == null)
            {
                return null;
            }

            var document = XDocument.Load(settings);
            var command = document.Descendants()
                .FirstOrDefault(element =>
                    element.Name.LocalName == "Command" &&
                    string.Equals((string?)element.Attribute("Name"), CommandName, StringComparison.OrdinalIgnoreCase));
            var entryPoint = (string?)command?.Attribute("EntryPoint");
            if (string.IsNullOrWhiteSpace(entryPoint))
            {
                return null;
            }

            var directory = Path.GetDirectoryName(settings)!;
            return (entryPoint!, Path.Combine(directory, entryPoint!));
        }

        private static HttpClient CreateHttpClient()
        {
            var client = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Alm4Dataverse-XrmToolBox/1.0");
            return client;
        }
    }
}
