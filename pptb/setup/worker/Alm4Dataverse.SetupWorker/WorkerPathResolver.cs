using System.Diagnostics;
using System.Text.RegularExpressions;

namespace Alm4Dataverse.SetupWorker;

internal static partial class WorkerPathResolver
{
    private const string Marker = "__ALM4D_PATH__";
    private const int MaxOverrideEntries = 32;

    private static readonly Lazy<string> BasePath = new(ResolveBasePath, LazyThreadSafetyMode.ExecutionAndPublication);

    [GeneratedRegex(@"\x1B\[[0-9;]*m", RegexOptions.CultureInvariant)]
    private static partial Regex AnsiEscape();

    public static string Resolve(string? home, IReadOnlyList<string>? overrides)
    {
        var entries = new List<string>();
        var seen = new HashSet<string>(PathComparer);

        if (overrides is not null)
        {
            if (overrides.Count > MaxOverrideEntries)
            {
                throw new SetupWorkerException($"At most {MaxOverrideEntries} additional tool folders are supported.");
            }

            foreach (var raw in overrides)
            {
                if (string.IsNullOrWhiteSpace(raw))
                {
                    continue;
                }

                var expanded = Expand(raw.Trim().Trim('"'), home);
                if (!Path.IsPathFullyQualified(expanded))
                {
                    throw new SetupWorkerException($"The additional tool folder '{raw}' must be an absolute path.");
                }
                if (!Directory.Exists(expanded))
                {
                    throw new SetupWorkerException($"The additional tool folder '{expanded}' does not exist.");
                }

                AddEntry(entries, seen, Path.TrimEndingDirectorySeparator(expanded));
            }
        }

        AddPathString(entries, seen, BasePath.Value);
        return string.Join(Path.PathSeparator, entries);
    }

    public static string? GetUserHome()
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (!string.IsNullOrWhiteSpace(home))
        {
            return home;
        }

        var environmentHome = Environment.GetEnvironmentVariable("HOME") ??
                              Environment.GetEnvironmentVariable("USERPROFILE");
        if (!string.IsNullOrWhiteSpace(environmentHome))
        {
            return environmentHome;
        }

        return ReadUnixUser()?.Home;
    }

    private static StringComparer PathComparer =>
        OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal;

    private static string ResolveBasePath()
    {
        var entries = new List<string>();
        var seen = new HashSet<string>(PathComparer);

        AddPathString(entries, seen, Environment.GetEnvironmentVariable("PATH"));

        if (OperatingSystem.IsWindows())
        {
            AddPathString(entries, seen, ReadWindowsPath(EnvironmentVariableTarget.User));
            AddPathString(entries, seen, ReadWindowsPath(EnvironmentVariableTarget.Machine));
            AddKnownWindowsPaths(entries, seen);
        }
        else
        {
            AddPathString(entries, seen, ReadEtcEnvironmentPath());
            AddPathString(entries, seen, ReadLoginShellPath());
            AddKnownUnixPaths(entries, seen);
        }

        return string.Join(Path.PathSeparator, entries);
    }

    private static string? ReadWindowsPath(EnvironmentVariableTarget target)
    {
        try
        {
            return Environment.GetEnvironmentVariable("PATH", target);
        }
        catch
        {
            return null;
        }
    }

    private static void AddKnownWindowsPaths(List<string> entries, HashSet<string> seen)
    {
        var system = Environment.GetFolderPath(Environment.SpecialFolder.System);
        var programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        var programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

        AddEntry(entries, seen, system);
        AddEntry(entries, seen, Environment.GetEnvironmentVariable("SystemRoot"));
        AddEntry(entries, seen, Path.Combine(system, "WindowsPowerShell", "v1.0"));
        AddEntry(entries, seen, Path.Combine(localAppData, "Microsoft", "WindowsApps"));

        foreach (var root in new[] { programFiles, programFilesX86 })
        {
            AddEntry(entries, seen, Path.Combine(root, "Git", "cmd"));
            AddEntry(entries, seen, Path.Combine(root, "Git", "bin"));
            AddEntry(entries, seen, Path.Combine(root, "GitHub CLI"));
            AddEntry(entries, seen, Path.Combine(root, "Microsoft SDKs", "Azure", "CLI2", "wbin"));
        }

        AddEntry(entries, seen, Path.Combine(localAppData, "Programs", "Git", "cmd"));
        AddEntry(entries, seen, Path.Combine(localAppData, "Programs", "Git", "bin"));
        AddEntry(entries, seen, Path.Combine(localAppData, "Programs", "GitHub CLI"));
    }

    private static void AddKnownUnixPaths(List<string> entries, HashSet<string> seen)
    {
        foreach (var entry in new[]
                 {
                     "/usr/local/sbin",
                     "/usr/local/bin",
                     "/usr/sbin",
                     "/usr/bin",
                     "/sbin",
                     "/bin",
                     "/opt/homebrew/bin",
                     "/opt/local/bin",
                     "/snap/bin",
                     "/var/lib/snapd/snap/bin",
                 })
        {
            AddEntry(entries, seen, entry);
        }

        var home = GetUserHome();
        if (!string.IsNullOrWhiteSpace(home))
        {
            AddEntry(entries, seen, Path.Combine(home, ".local", "bin"));
            AddEntry(entries, seen, Path.Combine(home, "bin"));
        }
    }

    private static string? ReadEtcEnvironmentPath()
    {
        if (OperatingSystem.IsWindows())
        {
            return null;
        }

        try
        {
            foreach (var line in File.ReadLines("/etc/environment"))
            {
                var trimmed = line.Trim();
                if (trimmed.StartsWith('#'))
                {
                    continue;
                }
                if (trimmed.StartsWith("export ", StringComparison.Ordinal))
                {
                    trimmed = trimmed[7..].TrimStart();
                }
                if (!trimmed.StartsWith("PATH=", StringComparison.Ordinal))
                {
                    continue;
                }

                var value = trimmed[5..].Trim();
                if (value.Length >= 2 &&
                    ((value[0] == '"' && value[^1] == '"') || (value[0] == '\'' && value[^1] == '\'')))
                {
                    value = value[1..^1];
                }
                return value;
            }
        }
        catch
        {
            // /etc/environment is optional and differs between distributions.
        }

        return null;
    }

    private static string? ReadLoginShellPath()
    {
        var shell = FindLoginShell();
        if (shell is null)
        {
            return null;
        }

        var shellName = Path.GetFileNameWithoutExtension(shell).ToLowerInvariant();
        var command = shellName switch
        {
            "fish" => $"printf '\\n{Marker}%s\\n' (string join : $PATH)",
            "sh" or "bash" or "zsh" or "dash" or "ksh" or "csh" or "tcsh" =>
                $"printf '\\n{Marker}%s\\n' \"$PATH\"",
            _ => null,
        };
        if (command is null)
        {
            return null;
        }

        try
        {
            var startInfo = new ProcessStartInfo
            {
                FileName = shell,
                UseShellExecute = false,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true,
            };
            startInfo.ArgumentList.Add("-lc");
            startInfo.ArgumentList.Add(command);
            startInfo.Environment["PATH"] = "/usr/bin:/bin";
            startInfo.Environment["LANG"] = "C";
            startInfo.Environment["LC_ALL"] = "C";

            var home = GetUserHome();
            if (!string.IsNullOrWhiteSpace(home))
            {
                startInfo.Environment["HOME"] = home;
            }
            startInfo.Environment["USER"] = Environment.UserName;
            startInfo.Environment["LOGNAME"] = Environment.UserName;

            using var process = Process.Start(startInfo);
            if (process is null)
            {
                return null;
            }

            process.StandardInput.Close();
            var stdout = process.StandardOutput.ReadToEndAsync();
            var stderr = process.StandardError.ReadToEndAsync();
            if (!process.WaitForExit(3000))
            {
                try
                {
                    process.Kill(entireProcessTree: true);
                }
                catch
                {
                    // The shell may have exited between the timeout and the kill.
                }
                return null;
            }

            _ = ReadWithTimeout(stderr, 1000);
            var output = AnsiEscape().Replace(ReadWithTimeout(stdout, 1000), string.Empty);
            var markerLine = output
                .Split('\n', StringSplitOptions.RemoveEmptyEntries)
                .LastOrDefault(line => line.Contains(Marker, StringComparison.Ordinal));
            if (markerLine is null)
            {
                return null;
            }

            var markerIndex = markerLine.IndexOf(Marker, StringComparison.Ordinal);
            return markerLine[(markerIndex + Marker.Length)..].Trim();
        }
        catch
        {
            // Login-shell discovery is best effort. The known paths remain as a fallback.
            return null;
        }
    }

    private static string ReadWithTimeout(Task<string> task, int milliseconds)
    {
        try
        {
            return task.WaitAsync(TimeSpan.FromMilliseconds(milliseconds)).GetAwaiter().GetResult();
        }
        catch
        {
            return string.Empty;
        }
    }

    private static string? FindLoginShell()
    {
        var configured = Environment.GetEnvironmentVariable("SHELL");
        if (IsUsableShell(configured))
        {
            return configured;
        }

        var user = ReadUnixUser();
        if (user is not null && IsUsableShell(user.Shell))
        {
            return user.Shell;
        }

        var candidates = OperatingSystem.IsMacOS()
            ? new[] { "/bin/zsh", "/bin/bash", "/bin/sh" }
            : new[] { "/bin/bash", "/bin/sh" };
        return candidates.FirstOrDefault(File.Exists);
    }

    private static bool IsUsableShell(string? path)
    {
        if (string.IsNullOrWhiteSpace(path) || !Path.IsPathFullyQualified(path) || !File.Exists(path))
        {
            return false;
        }

        return Path.GetFileNameWithoutExtension(path).ToLowerInvariant() is
            "sh" or "bash" or "zsh" or "dash" or "ksh" or "csh" or "tcsh" or "fish";
    }

    private static UnixUser? ReadUnixUser()
    {
        if (OperatingSystem.IsWindows())
        {
            return null;
        }

        try
        {
            var userName = Environment.UserName;
            foreach (var line in File.ReadLines("/etc/passwd"))
            {
                var fields = line.Split(':');
                if (fields.Length >= 7 && string.Equals(fields[0], userName, StringComparison.Ordinal))
                {
                    return new UnixUser(fields[5], fields[6]);
                }
            }
        }
        catch
        {
            // macOS may resolve local accounts through Open Directory rather than /etc/passwd.
        }

        return null;
    }

    private static void AddPathString(List<string> entries, HashSet<string> seen, string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return;
        }

        foreach (var entry in value.Split(
                     Path.PathSeparator,
                     StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            AddEntry(entries, seen, entry);
        }
    }

    private static void AddEntry(List<string> entries, HashSet<string> seen, string? entry)
    {
        if (string.IsNullOrWhiteSpace(entry))
        {
            return;
        }

        var expanded = Environment.ExpandEnvironmentVariables(entry.Trim().Trim('"'));
        if (string.IsNullOrWhiteSpace(expanded) ||
            expanded.IndexOfAny(['\0', '\r', '\n']) >= 0 ||
            !Path.IsPathFullyQualified(expanded))
        {
            return;
        }

        if (seen.Add(expanded))
        {
            entries.Add(expanded);
        }
    }

    private static string Expand(string value, string? home)
    {
        if (!string.IsNullOrWhiteSpace(home))
        {
            if (string.Equals(value, "~", StringComparison.Ordinal))
            {
                value = home;
            }
            else if (value.StartsWith("~/", StringComparison.Ordinal) ||
                     value.StartsWith("~\\", StringComparison.Ordinal))
            {
                value = Path.Combine(home, value[2..]);
            }

            value = value
                .Replace("${HOME}", home, StringComparison.Ordinal)
                .Replace("$HOME", home, StringComparison.Ordinal);
        }

        return Environment.ExpandEnvironmentVariables(value);
    }

    private sealed record UnixUser(string Home, string Shell);
}
