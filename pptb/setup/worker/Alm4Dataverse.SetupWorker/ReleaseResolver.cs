using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using Newtonsoft.Json;
using System.Text.RegularExpressions;

namespace Alm4Dataverse.SetupWorker;

public sealed record ReleaseInfo(
    [property: JsonProperty("version")] string Version,
    [property: JsonProperty("tag")] string Tag,
    [property: JsonProperty("provider")] string Provider,
    [property: JsonProperty("assetName")] string AssetName,
    [property: JsonProperty("assetUrl")] string AssetUrl,
    [property: JsonProperty("sha256")] string Sha256,
    [property: JsonProperty("publishedAt")] string? PublishedAt);

public sealed record ReleaseOption(
    [property: JsonProperty("version")] string Version,
    [property: JsonProperty("tag")] string Tag,
    [property: JsonProperty("isPrerelease")] bool IsPrerelease,
    [property: JsonProperty("publishedAt")] string? PublishedAt,
    [property: JsonProperty("kind")] string Kind = "release");

public sealed record SharedSourceConfiguration(
    [property: JsonProperty("exists")] bool Exists,
    [property: JsonProperty("provider")] string? Provider,
    [property: JsonProperty("repository")] string? Repository,
    [property: JsonProperty("ref")] string? Ref,
    [property: JsonProperty("targetOrganization")] string? TargetOrganization = null,
    [property: JsonProperty("targetProject")] string? TargetProject = null);

public sealed class SetupWorkerException : Exception
{
    public SetupWorkerException(string message) : base(message)
    {
    }

    public SetupWorkerException(string message, Exception innerException) : base(message, innerException)
    {
    }
}

public sealed partial class ReleaseResolver
{
    private const string Repository = "ALM4Dataverse/ALM4Dataverse";
    private const string ReleaseDownloadPrefix = "https://github.com/ALM4Dataverse/ALM4Dataverse/releases/download/";
    private const string MinimumSafeReleaseVersion = "1.34.0";
    private const long MaximumScriptBytes = 20 * 1024 * 1024;
    private static readonly Version MinimumSafeVersion = new(1, 34, 0);

    private static readonly HttpClient Http = CreateHttpClient();

    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$", RegexOptions.CultureInvariant)]
    private static partial Regex TagPattern();

    [GeneratedRegex("^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$", RegexOptions.CultureInvariant)]
    private static partial Regex RepositoryPattern();

    [GeneratedRegex("^v?(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$", RegexOptions.CultureInvariant)]
    private static partial Regex StableReleaseVersionPattern();

    private static HttpClient CreateHttpClient()
    {
        var client = new HttpClient
        {
            Timeout = TimeSpan.FromSeconds(45),
        };
        var workerVersion = typeof(ReleaseResolver).Assembly.GetName().Version?.ToString(3) ?? "0.0.0";
        client.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("Alm4Dataverse-Setup-Worker", workerVersion));
        client.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        client.DefaultRequestHeaders.Add("X-GitHub-Api-Version", "2022-11-28");
        return client;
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

    public async Task<ReleaseInfo> ResolveAsync(string provider, string? tag, CancellationToken cancellationToken)
    {
        var assetName = AssetNameFor(provider);
        string apiUrl;
        if (string.IsNullOrWhiteSpace(tag) || string.Equals(tag, "latest", StringComparison.OrdinalIgnoreCase))
        {
            apiUrl = $"https://api.github.com/repos/{Repository}/releases/latest";
        }
        else
        {
            var trimmed = tag.Trim();
            if (!TagPattern().IsMatch(trimmed) || trimmed.Contains("..", StringComparison.Ordinal) || trimmed.Contains("@{", StringComparison.Ordinal))
            {
                throw new SetupWorkerException("The requested release tag is not valid.");
            }
            apiUrl = $"https://api.github.com/repos/{Repository}/releases/tags/{Uri.EscapeDataString(trimmed)}";
        }

        HttpResponseMessage response;
        try
        {
            response = await Http.GetAsync(apiUrl, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
        {
            throw new SetupWorkerException("Could not reach GitHub to resolve the ALM4Dataverse release. Check network access and try again.", error);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                throw new SetupWorkerException($"GitHub returned {(int)response.StatusCode} while resolving the ALM4Dataverse release.");
            }

            using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false));
            var root = document.RootElement;
            var tagName = root.TryGetProperty("tag_name", out var tagElement) ? tagElement.GetString() : null;
            if (string.IsNullOrWhiteSpace(tagName))
            {
                throw new SetupWorkerException("The GitHub release response did not include a tag name.");
            }

            if (!root.TryGetProperty("prerelease", out var prereleaseElement) ||
                prereleaseElement.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
            {
                throw new SetupWorkerException("The GitHub release response did not include a valid prerelease status.");
            }
            if (prereleaseElement.GetBoolean())
            {
                throw new SetupWorkerException($"The ALM4Dataverse release '{tagName}' is a prerelease. Choose a stable release version {MinimumSafeReleaseVersion} or later.");
            }

            var versionMatch = StableReleaseVersionPattern().Match(tagName);
            if (!versionMatch.Success || !Version.TryParse(tagName.StartsWith('v') ? tagName[1..] : tagName, out var releaseVersion))
            {
                throw new SetupWorkerException($"The ALM4Dataverse release tag '{tagName}' is not a stable semantic version. Choose a stable release version {MinimumSafeReleaseVersion} or later.");
            }
            if (releaseVersion < MinimumSafeVersion)
            {
                throw new SetupWorkerException($"The ALM4Dataverse release '{tagName}' is older than the minimum safe version {MinimumSafeReleaseVersion}. Update ALM4Dataverse and try again.");
            }

            var publishedAt = root.TryGetProperty("published_at", out var publishedElement) ? publishedElement.GetString() : null;

            if (!root.TryGetProperty("assets", out var assets) || assets.ValueKind != JsonValueKind.Array)
            {
                throw new SetupWorkerException("The GitHub release response did not include assets.");
            }

            foreach (var asset in assets.EnumerateArray())
            {
                var name = asset.TryGetProperty("name", out var nameElement) ? nameElement.GetString() : null;
                if (!string.Equals(name, assetName, StringComparison.Ordinal))
                {
                    continue;
                }

                var assetUrl = asset.TryGetProperty("browser_download_url", out var urlElement) ? urlElement.GetString() : null;
                if (string.IsNullOrWhiteSpace(assetUrl) || !assetUrl.StartsWith(ReleaseDownloadPrefix, StringComparison.Ordinal))
                {
                    throw new SetupWorkerException("The release asset URL is not an ALM4Dataverse GitHub release download.");
                }

                var digest = asset.TryGetProperty("digest", out var digestElement) ? digestElement.GetString() : null;
                if (string.IsNullOrWhiteSpace(digest) || !digest.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase))
                {
                    throw new SetupWorkerException("The release asset does not publish a SHA-256 digest, so it cannot be verified.");
                }

                var sha256 = digest["sha256:".Length..].Trim().ToLowerInvariant();
                if (sha256.Length != 64 || sha256.Any(character => !Uri.IsHexDigit(character)))
                {
                    throw new SetupWorkerException("The release asset SHA-256 digest is malformed.");
                }

                var version = tagName.StartsWith('v') ? tagName[1..] : tagName;
                return new ReleaseInfo(version, tagName, provider, assetName, assetUrl, sha256, publishedAt);
            }

            throw new SetupWorkerException($"The latest ALM4Dataverse release does not contain {assetName}.");
        }
    }

    public async Task<IReadOnlyList<ReleaseOption>> ListSharedReleasesAsync(string repository, CancellationToken cancellationToken)
    {
        var trimmedRepository = repository?.Trim();
        if (string.IsNullOrWhiteSpace(trimmedRepository) || !RepositoryPattern().IsMatch(trimmedRepository))
        {
            throw new SetupWorkerException("GitHub shared repositories must use owner/repository format.");
        }

        var repositoryParts = trimmedRepository.Split('/', 2);
        var releases = new List<ReleaseOption>();

        var apiUrl = $"https://api.github.com/repos/{Uri.EscapeDataString(repositoryParts[0])}/{Uri.EscapeDataString(repositoryParts[1])}/releases?per_page=100";
        HttpResponseMessage response;
        try
        {
            response = await Http.GetAsync(apiUrl, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);
        }
        catch (Exception error) when (error is HttpRequestException || error is TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            throw new SetupWorkerException($"Could not reach GitHub to list releases for '{trimmedRepository}'. Check network access and try again.", error);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                throw new SetupWorkerException($"GitHub returned {(int)response.StatusCode} while listing releases for '{trimmedRepository}'.");
            }

            using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false));
            if (document.RootElement.ValueKind != JsonValueKind.Array)
            {
                throw new SetupWorkerException("The GitHub release list response was not an array.");
            }

            foreach (var release in document.RootElement.EnumerateArray())
            {
                var tagName = release.TryGetProperty("tag_name", out var tagElement) ? tagElement.GetString() : null;
                if (string.IsNullOrWhiteSpace(tagName) || !TagPattern().IsMatch(tagName) ||
                    tagName.Contains("..", StringComparison.Ordinal) || tagName.Contains("@{", StringComparison.Ordinal))
                {
                    continue;
                }

                var isPrerelease = release.TryGetProperty("prerelease", out var prereleaseElement) &&
                                   prereleaseElement.ValueKind == JsonValueKind.True;
                var publishedAt = release.TryGetProperty("published_at", out var publishedElement)
                    ? publishedElement.GetString()
                    : null;
                releases.Add(new ReleaseOption(VersionForTag(tagName), tagName, isPrerelease, publishedAt, "release"));
            }
        }

        return releases;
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
                        $"The existing setup script '{finalPath}' does not match the published digest. Delete it or choose another working folder.");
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
                    throw new SetupWorkerException("The downloaded setup script did not match the published SHA-256 digest.");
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

    private static async Task<bool> HashMatchesAsync(string path, string expected, CancellationToken cancellationToken)
    {
        await using var stream = File.OpenRead(path);
        var actual = Convert.ToHexString(await SHA256.HashDataAsync(stream, cancellationToken).ConfigureAwait(false)).ToLowerInvariant();
        return string.Equals(actual, expected, StringComparison.Ordinal);
    }

    private static string VersionForTag(string tag)
    {
        return tag.StartsWith('v') ? tag[1..] : tag;
    }
}
