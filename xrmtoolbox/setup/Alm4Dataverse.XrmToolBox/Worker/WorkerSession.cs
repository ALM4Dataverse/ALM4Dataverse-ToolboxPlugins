using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Alm4Dataverse.Toolbox;
using Newtonsoft.Json.Linq;

namespace Alm4Dataverse.XrmToolBox.Worker
{
    internal sealed class WorkerSession : IDisposable
    {
        private readonly JsonRpcStdioClient _client;
        private readonly string _workerPath;
        private bool _disposed;

        private WorkerSession(string workerPath, Action<string>? log, Action<string, JToken?>? notification)
        {
            _workerPath = workerPath;
            _client = new JsonRpcStdioClient(log);
            if (notification != null)
            {
                _client.NotificationReceived += (_, args) => notification(args.Method, args.Parameters);
            }
        }

        public static async Task<WorkerSession> StartAsync(
            string workerPath,
            Action<string>? log,
            Action<string, JToken?>? notification,
            CancellationToken cancellationToken)
        {
            if (!File.Exists(workerPath))
            {
                throw new SetupWorkerException("The ALM4Dataverse setup worker executable was not found.");
            }

            var session = new WorkerSession(workerPath, log, notification);
            try
            {
                var startInfo = session.CreateStartInfo();
                await session._client.StartAsync(startInfo, cancellationToken).ConfigureAwait(false);
                return session;
            }
            catch
            {
                session.Dispose();
                throw;
            }
        }

        public Task<JToken?> RequestAsync(string method, JToken? parameters, CancellationToken cancellationToken)
        {
            if (_disposed)
            {
                throw new SetupWorkerException("The setup worker session has been closed.");
            }
            return _client.RequestAsync(method, parameters, cancellationToken);
        }

        public async Task StopAsync()
        {
            if (_disposed)
            {
                return;
            }
            try
            {
                await _client.RequestAsync(WorkerProtocol.StopSetup, new JObject(), CancellationToken.None)
                    .ConfigureAwait(false);
            }
            catch
            {
                // The worker may already have stopped.
            }
        }

        private ProcessStartInfo CreateStartInfo()
        {
            var dotnet = ResolveDotnetHost()
                ?? throw new SetupWorkerException(
                    "The .NET 10 runtime is required by the ALM4Dataverse setup worker. Install the .NET 10 runtime and try again.");

            var startInfo = new ProcessStartInfo
            {
                FileName = dotnet,
                Arguments = $"\"{_workerPath}\"",
                WorkingDirectory = Path.GetDirectoryName(_workerPath) ?? Path.GetTempPath(),
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            startInfo.EnvironmentVariables["DOTNET_CLI_TELEMETRY_OPTOUT"] = "1";
            startInfo.EnvironmentVariables["DOTNET_NOLOGO"] = "1";
            return startInfo;
        }

        private static string? ResolveDotnetHost()
        {
            var hostPath = Environment.GetEnvironmentVariable("DOTNET_HOST_PATH");
            if (!string.IsNullOrWhiteSpace(hostPath) && File.Exists(hostPath))
            {
                return hostPath;
            }

            var executable = OperatingSystemIsWindows() ? "dotnet.exe" : "dotnet";
            var path = Environment.GetEnvironmentVariable("PATH");
            if (!string.IsNullOrWhiteSpace(path))
            {
                foreach (var directory in path.Split(Path.PathSeparator))
                {
                    if (string.IsNullOrWhiteSpace(directory))
                    {
                        continue;
                    }
                    try
                    {
                        var candidate = Path.Combine(directory.Trim(), executable);
                        if (File.Exists(candidate))
                        {
                            return candidate;
                        }
                    }
                    catch (ArgumentException)
                    {
                        // Ignore malformed PATH entries.
                    }
                }
            }

            var programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            var candidatePath = Path.Combine(programFiles, "dotnet", executable);
            if (File.Exists(candidatePath))
            {
                return candidatePath;
            }

            var programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            candidatePath = Path.Combine(programFilesX86, "dotnet", executable);
            return File.Exists(candidatePath) ? candidatePath : null;
        }

        private static bool OperatingSystemIsWindows()
        {
            return Environment.OSVersion.Platform == PlatformID.Win32NT;
        }

        public void Dispose()
        {
            if (_disposed)
            {
                return;
            }
            _disposed = true;
            _client.Dispose();
        }
    }
}
