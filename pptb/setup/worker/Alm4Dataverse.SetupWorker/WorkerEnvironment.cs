using System.Runtime.InteropServices;
using System.Text;

namespace Alm4Dataverse.SetupWorker;

internal static class WorkerEnvironment
{
    private static readonly UTF8Encoding StrictUtf8 = new(false, true);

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

    public static string ResolvePath()
    {
        if (OperatingSystem.IsWindows())
        {
            var machinePath = Environment.GetEnvironmentVariable("PATH", EnvironmentVariableTarget.Machine);
            var userPath = Environment.GetEnvironmentVariable("PATH", EnvironmentVariableTarget.User);
            var paths = new[] { machinePath, userPath }.Where(value => !string.IsNullOrWhiteSpace(value)).ToArray();
            if (paths.Length == 0)
            {
                throw new SetupWorkerException("Could not read PATH from the Windows Machine or User environment. Setup cannot locate prerequisite commands.");
            }

            return string.Join(Path.PathSeparator, paths);
        }

        if (OperatingSystem.IsLinux())
        {
            return ReadLinuxParentPath();
        }

        throw new SetupWorkerException("PATH recovery is supported only on Windows and Linux.");
    }

    private static string ReadLinuxParentPath()
    {
        var parentProcessId = GetParentProcessId();
        if (parentProcessId <= 1)
        {
            throw new SetupWorkerException("Could not identify the ToolBox parent process to read its PATH.");
        }

        var environmentPath = $"/proc/{parentProcessId}/environ";
        byte[] environment;
        try
        {
            environment = File.ReadAllBytes(environmentPath);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw new SetupWorkerException("Could not read the ToolBox parent PATH from /proc. Check process-environment access and required setup prerequisites.", error);
        }

        var start = 0;
        while (start < environment.Length)
        {
            var end = Array.IndexOf(environment, (byte)0, start);
            if (end < 0)
            {
                end = environment.Length;
            }

            var separator = Array.IndexOf(environment, (byte)'=', start, end - start);
            if (separator - start == 4 &&
                environment[start] == (byte)'P' &&
                environment[start + 1] == (byte)'A' &&
                environment[start + 2] == (byte)'T' &&
                environment[start + 3] == (byte)'H')
            {
                string path;
                try
                {
                    path = StrictUtf8.GetString(environment, separator + 1, end - separator - 1);
                }
                catch (DecoderFallbackException error)
                {
                    throw new SetupWorkerException("The ToolBox parent PATH is not valid UTF-8 and cannot be restored safely.", error);
                }

                if (string.IsNullOrWhiteSpace(path))
                {
                    throw new SetupWorkerException("The ToolBox parent PATH is empty. Setup cannot locate prerequisite commands.");
                }

                return path;
            }

            start = end + 1;
        }

        throw new SetupWorkerException("The ToolBox parent process did not expose a PATH variable. Setup cannot locate prerequisite commands.");
    }

    [DllImport("libc", EntryPoint = "getppid")]
    private static extern int GetParentProcessId();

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
                    return new UnixUser(fields[5]);
                }
            }
        }
        catch
        {
            // Some macOS users are resolved through Open Directory rather than /etc/passwd.
        }

        return null;
    }

    private sealed record UnixUser(string Home);
}
