using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Alm4Dataverse.Toolbox;

namespace Alm4Dataverse.SetupWorker;

/// <summary>
/// Resolves the single ALM4Dataverse release that this worker was built with.
/// The release tag and both asset digests are embedded in the worker from
/// <c>pinned-release.json</c>; the worker never follows latest or accepts a
/// caller-supplied version.
/// </summary>
public sealed class ReleaseResolver
{
    private const string Repository = "ALM4Dataverse/ALM4Dataverse";
    private const string ReleaseDownloadPrefix = "https://github.com/ALM4Dataverse/ALM4Dataverse/releases/download/";
    private const string GitHubSharedRepository = "ALM4Dataverse/ALM4Dataverse";
    private const string AzureDevOpsSharedRepository = "ALM4Dataverse";
    private const string AzureDevOpsSharedRef = "main";
    private const string ResourceName = "Alm4Dataverse.SetupWorker.pinned-release.json";
    private const long MaximumScriptBytes = 20 * 1024 * 1024;

    private static readonly HttpClient Http = CreateHttpClient();
    private static readonly Lazy<PinnedReleaseFile> Pinned = new(LoadPinnedRelease, LazyThreadSafetyMode.ExecutionAndPublication);

    public static string PinnedTag => Pinned.Value.Tag;

    public static string PinnedVersion => Pinned.Value.Version;

    public static string SharedRepositoryFor(string provider)
    {
        return provider switch
        {
            "github" => GitHubSharedRepository,
            "azdo" => AzureDevOpsSharedRepository,
            _ => throw new SetupWorkerException("The setup provider must be github or azdo."),
        };
    }

    public static string SharedRefFor(string provider)
    {
        return provider == "github" ? Pinned.Value.Tag : AzureDevOpsSharedRef;
    }

    public static string AssetNameFor(string provider)
    {
        return provider switch
        {
            "github" => "setup-github.ps1",
            "azdo" => "setup-azdo.ps1",
            _ => throw new SetupWorkerException("The setup provider must be github or azdo."),
        };
    }

    public ReleaseInfo Resolve(string provider)
    {
        var pinned = Pinned.Value;
        var assetName = AssetNameFor(provider);
        if (!pinned.Assets.TryGetValue(provider, out var asset))
        {
            throw new SetupWorkerException($"The pinned ALM4Dataverse release does not include a {provider} setup asset.");
        }
        if (!string.Equals(asset.Name, assetName, StringComparison.Ordinal))
        {
            throw new SetupWorkerException($"The pinned ALM4Dataverse release names the {provider} setup asset '{asset.Name}' instead of '{assetName}'.");
        }
        if (asset.Sha256.Length != 64 || asset.Sha256.Any(character => !Uri.IsHexDigit(character)))
        {
            throw new SetupWorkerException("The pinned ALM4Dataverse setup asset SHA-256 digest is malformed.");
        }

        return new ReleaseInfo(
            pinned.Version,
            pinned.Tag,
            provider,
            asset.Name,
            $"{ReleaseDownloadPrefix}{pinned.Tag}/{asset.Name}",
            asset.Sha256.ToLowerInvariant(),
            null);
    }

    public async Task<string> DownloadAndVerifyAsync(ReleaseInfo release, string workingDirectory, CancellationToken cancellationToken)
    {
        var stateDirectory = Path.Combine(workingDirectory, ".alm4dataverse");
        Directory.CreateDirectory(stateDirectory);

        var finalName = $"setup-{release.Provider}.ps1";
        var finalPath = Path.Combine(workingDirectory, finalName);
        if (File.Exists(finalPath) && await HashMatchesAsync(finalPath, release.Sha256, cancellationToken).ConfigureAwait(false))
        {
            return finalPath;
        }

        if (File.Exists(finalPath))
        {
            finalName = $"setup-{release.Provider}-{release.Version}.ps1";
            finalPath = Path.Combine(workingDirectory, finalName);
            if (File.Exists(finalPath) && await HashMatchesAsync(finalPath, release.Sha256, cancellationToken).ConfigureAwait(false))
            {
                return finalPath;
            }

            if (File.Exists(finalPath))
            {
                finalName = $"setup-{release.Provider}-{release.Version}-{release.Sha256[..8]}.ps1";
                finalPath = Path.Combine(workingDirectory, finalName);
                if (File.Exists(finalPath) && await HashMatchesAsync(finalPath, release.Sha256, cancellationToken).ConfigureAwait(false))
                {
                    return finalPath;
                }
                if (File.Exists(finalPath))
                {
                    throw new SetupWorkerException(
                        $"The existing setup script '{finalPath}' does not match the pinned digest. Delete it or choose another working folder.");
                }
            }
        }

        var tempPath = Path.Combine(stateDirectory, $"setup-{Guid.NewGuid():N}.tmp");
        try
        {
            using var response = await Http.GetAsync(release.AssetUrl, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode)
            {
                throw new SetupWorkerException($"GitHub returned {(int)response.StatusCode} while downloading {release.AssetName}.");
            }

            await using (var source = await response.Content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false))
            await using (var destination = new FileStream(tempPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, FileOptions.Asynchronous))
            using (var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256))
            {
                var buffer = new byte[81920];
                long total = 0;
                int read;
                while ((read = await source.ReadAsync(buffer, cancellationToken).ConfigureAwait(false)) > 0)
                {
                    total += read;
                    if (total > MaximumScriptBytes)
                    {
                        throw new SetupWorkerException("The setup script is larger than the 20 MB safety limit.");
                    }
                    hash.AppendData(buffer, 0, read);
                    await destination.WriteAsync(buffer.AsMemory(0, read), cancellationToken).ConfigureAwait(false);
                }

                var actual = Convert.ToHexString(hash.GetHashAndReset()).ToLowerInvariant();
                if (!string.Equals(actual, release.Sha256, StringComparison.Ordinal))
                {
                    throw new SetupWorkerException("The downloaded setup script did not match the pinned SHA-256 digest.");
                }
            }

            File.Move(tempPath, finalPath, overwrite: true);
            return finalPath;
        }
        catch
        {
            try
            {
                if (File.Exists(tempPath))
                {
                    File.Delete(tempPath);
                }
            }
            catch
            {
                // Cleanup is best effort.
            }
            throw;
        }
    }

    private static PinnedReleaseFile LoadPinnedRelease()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(ResourceName)
            ?? throw new SetupWorkerException("The worker is missing its pinned ALM4Dataverse release manifest.");
        var pinned = JsonSerializer.Deserialize<PinnedReleaseFile>(stream, new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true,
        }) ?? throw new SetupWorkerException("The pinned ALM4Dataverse release manifest is empty.");

        pinned.Tag = pinned.Tag?.Trim() ?? string.Empty;
        pinned.Version = pinned.Version?.Trim() ?? string.Empty;
        if (!System.Text.RegularExpressions.Regex.IsMatch(pinned.Tag, "^v[0-9]+\\.[0-9]+\\.[0-9]+$", System.Text.RegularExpressions.RegexOptions.CultureInvariant))
        {
            throw new SetupWorkerException("The pinned ALM4Dataverse release tag is not a stable v<major.minor.patch> tag.");
        }
        if (!string.Equals(pinned.Tag[1..], pinned.Version, StringComparison.Ordinal))
        {
            throw new SetupWorkerException("The pinned ALM4Dataverse version does not match its release tag.");
        }
        if (pinned.Assets is null || pinned.Assets.Count == 0)
        {
            throw new SetupWorkerException("The pinned ALM4Dataverse release manifest does not list any assets.");
        }
        foreach (var pair in pinned.Assets)
        {
            pair.Value.Name = pair.Value.Name?.Trim() ?? string.Empty;
            pair.Value.Sha256 = pair.Value.Sha256?.Trim().ToLowerInvariant() ?? string.Empty;
            if (pair.Value.Name.Length == 0 ||
                pair.Value.Sha256.Length != 64 ||
                pair.Value.Sha256.Any(character => !Uri.IsHexDigit(character)))
            {
                throw new SetupWorkerException($"The pinned ALM4Dataverse release asset entry for '{pair.Key}' is malformed.");
            }
        }

        return pinned;
    }

    private static async Task<bool> HashMatchesAsync(string path, string expected, CancellationToken cancellationToken)
    {
        await using var stream = File.OpenRead(path);
        var actual = Convert.ToHexString(await SHA256.HashDataAsync(stream, cancellationToken).ConfigureAwait(false)).ToLowerInvariant();
        return string.Equals(actual, expected, StringComparison.Ordinal);
    }

    private static HttpClient CreateHttpClient()
    {
        var client = new HttpClient
        {
            Timeout = TimeSpan.FromSeconds(45),
        };
        var workerVersion = typeof(ReleaseResolver).Assembly.GetName().Version?.ToString(3) ?? "0.0.0";
        client.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("Alm4Dataverse-Setup-Worker", workerVersion));
        return client;
    }

    private sealed class PinnedReleaseFile
    {
        [JsonPropertyName("tag")]
        public string Tag { get; set; } = string.Empty;

        [JsonPropertyName("version")]
        public string Version { get; set; } = string.Empty;

        [JsonPropertyName("assets")]
        public Dictionary<string, PinnedAssetFile> Assets { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    }

    private sealed class PinnedAssetFile
    {
        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("sha256")]
        public string Sha256 { get; set; } = string.Empty;
    }
}
