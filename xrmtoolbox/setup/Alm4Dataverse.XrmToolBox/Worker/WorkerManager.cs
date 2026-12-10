using System;
using System.Collections.Concurrent;
using System.Threading;
using System.Threading.Tasks;
using Alm4Dataverse.Toolbox;
using Newtonsoft.Json.Linq;

namespace Alm4Dataverse.XrmToolBox.Worker
{
    internal sealed class WorkerManager : IDisposable
    {
        private readonly WorkerPackageInstaller _installer;
        private readonly PluginSettingsStore _settings;
        private readonly Action<string>? _log;
        private readonly ConcurrentDictionary<string, WorkerSession> _sessions =
            new ConcurrentDictionary<string, WorkerSession>(StringComparer.Ordinal);
        private bool _disposed;

        public WorkerManager(WorkerPackageInstaller installer, PluginSettingsStore settings, Action<string>? log = null)
        {
            _installer = installer;
            _settings = settings;
            _log = log;
        }

        public async Task<string> ConnectAsync(
            string sessionId,
            Action<string, JToken?>? notification,
            IProgress<WorkerInstallProgress>? installProgress,
            CancellationToken cancellationToken)
        {
            if (_disposed)
            {
                throw new SetupWorkerException("The setup worker manager has been closed.");
            }

            var workerPath = await _installer.EnsureWorkerAsync(
                _settings.WorkerNuGetSource,
                installProgress,
                cancellationToken).ConfigureAwait(false);

            var session = await WorkerSession.StartAsync(workerPath, _log, notification, cancellationToken)
                .ConfigureAwait(false);
            if (!_sessions.TryAdd(sessionId, session))
            {
                session.Dispose();
                throw new SetupWorkerException("The setup worker session could not be registered.");
            }
            return sessionId;
        }

        public WorkerSession Get(string sessionId)
        {
            return _sessions.TryGetValue(sessionId, out var session)
                ? session
                : throw new SetupWorkerException("The setup worker session is no longer available.");
        }

        public int SessionCount => _sessions.Count;

        public async Task StopAsync(string sessionId)
        {
            if (_sessions.TryGetValue(sessionId, out var session))
            {
                await session.StopAsync().ConfigureAwait(false);
            }
        }

        public void DisposeSession(string sessionId)
        {
            if (_sessions.TryRemove(sessionId, out var session))
            {
                session.Dispose();
            }
        }

        public void Dispose()
        {
            if (_disposed)
            {
                return;
            }
            _disposed = true;
            foreach (var pair in _sessions)
            {
                if (_sessions.TryRemove(pair.Key, out var session))
                {
                    session.Dispose();
                }
            }
        }
    }
}
