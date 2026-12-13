using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Alm4Dataverse.Toolbox;
using Alm4Dataverse.XrmToolBox.Worker;
using Microsoft.Web.WebView2.Core;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Alm4Dataverse.XrmToolBox
{
    /// <summary>
    /// Translates the shared React tool's ToolBox host API into XrmToolBox
    /// services and the ALM4Dataverse setup worker protocol.
    /// </summary>
    internal sealed class HostBridge : IDisposable
    {
        private static readonly HashSet<string> AllowedWorkerMethods = new HashSet<string>(StringComparer.Ordinal)
        {
            WorkerProtocol.CheckPrerequisites,
            WorkerProtocol.StartSetup,
            WorkerProtocol.ListRepositories,
            WorkerProtocol.Status,
            WorkerProtocol.StopSetup,
        };

        private readonly SetupControl _control;
        private readonly PluginSettingsStore _settings;
        private readonly WorkerManager _workers;
        private readonly Action<string> _log;
        private CoreWebView2? _webView;
        private bool _disposed;
        private volatile bool _preventClose;

        public HostBridge(SetupControl control, PluginSettingsStore settings, Action<string> log)
        {
            _control = control;
            _settings = settings;
            _log = log;
            WorkerPackageInstaller.LoadConfiguration();
            _workers = new WorkerManager(new WorkerPackageInstaller(log), settings, log);
        }

        public bool PreventClose => _preventClose;

        public bool HasActiveSetup => _workers.SessionCount > 0;

        public string WorkerSource
        {
            get
            {
                var environment = Environment.GetEnvironmentVariable("ALM4D_WORKER_NUGET_SOURCE");
                if (!string.IsNullOrWhiteSpace(environment))
                {
                    return environment.Trim();
                }
                if (!string.IsNullOrWhiteSpace(_settings.WorkerNuGetSource))
                {
                    return _settings.WorkerNuGetSource!;
                }
                return "https://api.nuget.org/v3/index.json";
            }
        }

        public void Attach(CoreWebView2 webView)
        {
            _webView = webView;
        }

        public void Handle(string json)
        {
            _ = HandleAsync(json);
        }

        private async Task HandleAsync(string json)
        {
            JToken? id = null;
            try
            {
                var request = JObject.Parse(json);
                if (!string.Equals(request.Value<string>("type"), "request", StringComparison.Ordinal))
                {
                    return;
                }

                id = request["id"];
                var method = request.Value<string>("method") ?? string.Empty;
                var parameters = request["params"] as JObject ?? new JObject();
                var result = await DispatchAsync(method, parameters).ConfigureAwait(false);
                PostResponse(id, result, null);
            }
            catch (Exception error)
            {
                _log($"Host bridge request failed: {error}");
                PostResponse(id, null, error.Message);
            }
        }

        private async Task<JToken?> DispatchAsync(string method, JObject parameters)
        {
            switch (method)
            {
                case "app.info":
                case "host.info":
                    return JObject.FromObject(new
                    {
                        hostName = "XrmToolBox",
                        hostKind = "xrmtoolbox",
                        version = GetType().Assembly.GetName().Version?.ToString() ?? "0.0.0",
                        workerSource = WorkerSource,
                    });

                case "theme.get":
                    return new JValue(ReadTheme());

                case "folder.select":
                    return ChooseFolder(parameters);

                case "clipboard.write":
                    CopyText(parameters);
                    return new JValue(true);

                case "external.open":
                    OpenExternal(parameters);
                    return new JValue(true);

                case "notification.show":
                    ShowNotification(parameters);
                    return new JValue(true);

                case "close.guard":
                    _preventClose = true;
                    return new JValue(true);

                case "close.release":
                    _preventClose = false;
                    return new JValue(true);

                case "fs.exists":
                    return new JValue(File.Exists(RequiredString(parameters, "path")));

                case "fs.readText":
                    return new JValue(ReadText(RequiredString(parameters, "path")));

                case "settings.get":
                    return _settings.Get(RequiredString(parameters, "key")) ?? JValue.CreateNull();

                case "settings.set":
                    _settings.Set(RequiredString(parameters, "key"), parameters["value"]);
                    return new JValue(true);

                case "connections.list":
                    return new JArray();

                case "worker.connect":
                    return await ConnectWorkerAsync(parameters).ConfigureAwait(false);

                case "worker.request":
                    return await RequestWorkerAsync(parameters).ConfigureAwait(false);

                case "worker.notify":
                    return new JValue(true);

                case "worker.stop":
                    await _workers.StopAsync(RequiredString(parameters, "sessionId")).ConfigureAwait(false);
                    return new JObject { ["stopped"] = true };

                case "worker.dispose":
                    _workers.DisposeSession(RequiredString(parameters, "sessionId"));
                    return new JValue(true);

                default:
                    throw new SetupWorkerException($"The XrmToolBox host does not support '{method}'.");
            }
        }

        private async Task<JToken> ConnectWorkerAsync(JObject parameters)
        {
            var connectId = RequiredString(parameters, "connectId");
            var workerName = parameters.Value<string>("name") ?? "setup";
            if (!string.Equals(workerName, "setup", StringComparison.Ordinal))
            {
                throw new SetupWorkerException("Only the ALM4Dataverse setup worker is available.");
            }

            var sessionId = Guid.NewGuid().ToString("N");
            var installProgress = new Progress<WorkerInstallProgress>(progress =>
            {
                SendWorkerNotification(connectId, WorkerProtocol.ProgressNotification, new JObject
                {
                    ["stage"] = "worker",
                    ["message"] = progress.Message,
                });
            });
            Action<string, JToken?> notification = (workerMethod, payload) =>
                SendWorkerNotification(sessionId, workerMethod, payload);

            await _workers.ConnectAsync(sessionId, notification, installProgress, CancellationToken.None)
                .ConfigureAwait(false);
            return new JObject { ["sessionId"] = sessionId };
        }

        private async Task<JToken?> RequestWorkerAsync(JObject parameters)
        {
            var method = RequiredString(parameters, "method");
            if (!AllowedWorkerMethods.Contains(method))
            {
                throw new SetupWorkerException($"The setup worker method '{method}' is not allowed.");
            }

            var sessionId = RequiredString(parameters, "sessionId");
            var session = _workers.Get(sessionId);
            return await session.RequestAsync(method, parameters["params"], CancellationToken.None)
                .ConfigureAwait(false);
        }

        private JToken? ChooseFolder(JObject parameters)
        {
            return Invoke(() =>
            {
                using var dialog = new FolderBrowserDialog
                {
                    Description = "Select the folder where ALM4Dataverse setup should run",
                    ShowNewFolderButton = true,
                };
                var defaultPath = parameters.Value<string>("defaultPath");
                if (!string.IsNullOrWhiteSpace(defaultPath) && Directory.Exists(defaultPath))
                {
                    dialog.SelectedPath = defaultPath;
                }
                return dialog.ShowDialog(_control) == DialogResult.OK
                    ? new JValue(dialog.SelectedPath)
                    : JValue.CreateNull();
            });
        }

        private void CopyText(JObject parameters)
        {
            var text = parameters.Value<string>("text") ?? string.Empty;
            Invoke(() =>
            {
                if (text.Length > 0)
                {
                    Clipboard.SetText(text);
                }
                return true;
            });
        }

        private static void OpenExternal(JObject parameters)
        {
            var raw = RequiredString(parameters, "url");
            if (!Uri.TryCreate(raw, UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            {
                throw new SetupWorkerException("Only http and https links can be opened.");
            }
            Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
        }

        private void ShowNotification(JObject parameters)
        {
            var title = parameters.Value<string>("title") ?? "ALM4Dataverse";
            var body = parameters.Value<string>("body") ?? string.Empty;
            var type = parameters.Value<string>("type") ?? "info";
            Invoke(() =>
            {
                try
                {
                    if (string.Equals(type, "error", StringComparison.OrdinalIgnoreCase))
                    {
                        _control.ShowError(body);
                    }
                    else if (string.Equals(type, "warning", StringComparison.OrdinalIgnoreCase))
                    {
                        _control.ShowWarning(body);
                    }
                    else
                    {
                        _control.ShowInfo(body);
                    }
                    _log($"{title}: {body}");
                }
                catch (Exception error)
                {
                    _log($"{title}: {body} ({error.Message})");
                }
                return true;
            });
        }

        private static string ReadText(string path)
        {
            using var stream = new FileStream(
                path,
                FileMode.Open,
                FileAccess.Read,
                FileShare.ReadWrite | FileShare.Delete);
            using var reader = new StreamReader(stream, Encoding.UTF8, true);
            return reader.ReadToEnd();
        }

        private static string RequiredString(JObject parameters, string name)
        {
            var value = parameters.Value<string>(name);
            if (string.IsNullOrWhiteSpace(value))
            {
                throw new SetupWorkerException($"The host request is missing '{name}'.");
            }
            return value!;
        }

        private T Invoke<T>(Func<T> action)
        {
            if (_control.IsDisposed)
            {
                throw new ObjectDisposedException(nameof(SetupControl));
            }
            return _control.InvokeRequired
                ? (T)_control.Invoke(action)
                : action();
        }

        internal void NotifyThemeChanged(string theme)
        {
            PostMessage(new JObject
            {
                ["type"] = "notification",
                ["method"] = "events.notification",
                ["params"] = new JObject
                {
                    ["event"] = "settings:updated",
                    ["data"] = new JObject { ["theme"] = theme },
                    ["timestamp"] = DateTimeOffset.UtcNow.ToString("o"),
                },
            });
        }

        private void SendWorkerNotification(string target, string method, JToken? payload)
        {
            PostMessage(new JObject
            {
                ["type"] = "notification",
                ["method"] = "worker.notification",
                ["params"] = new JObject
                {
                    ["target"] = target,
                    ["method"] = method,
                    ["payload"] = payload,
                },
            });
        }

        private void PostResponse(JToken? id, JToken? result, string? error)
        {
            var message = new JObject
            {
                ["type"] = "response",
                ["id"] = id,
            };
            if (error == null)
            {
                message["result"] = result ?? JValue.CreateNull();
            }
            else
            {
                message["error"] = error;
            }
            PostMessage(message);
        }

        private void PostMessage(JObject message)
        {
            var webView = _webView;
            if (webView == null || _disposed)
            {
                return;
            }
            if (_control.InvokeRequired)
            {
                try
                {
                    _control.BeginInvoke(new Action(() => PostMessageCore(webView, message)));
                }
                catch (InvalidOperationException)
                {
                    // The control is closing.
                }
            }
            else
            {
                PostMessageCore(webView, message);
            }
        }

        private void PostMessageCore(CoreWebView2 webView, JObject message)
        {
            try
            {
                webView.PostWebMessageAsJson(message.ToString(Formatting.None));
            }
            catch (Exception error)
            {
                _log($"The XrmToolBox host could not send a message to the tool UI: {error.Message}");
            }
        }

        internal static string ReadTheme()
        {
            try
            {
                foreach (var assembly in AppDomain.CurrentDomain.GetAssemblies())
                {
                    var optionsType = assembly.GetType("XrmToolBox.Options", false);
                    if (optionsType == null)
                    {
                        continue;
                    }
                    var instance = optionsType
                        .GetProperty("Instance", BindingFlags.Public | BindingFlags.Static)?
                        .GetValue(null);
                    var theme = optionsType.GetProperty("ThemeValue")?.GetValue(instance)?.ToString();
                    return string.Equals(theme, "Dark", StringComparison.OrdinalIgnoreCase) ? "dark" : "light";
                }
            }
            catch
            {
                // Fall back to the light theme.
            }
            return "light";
        }

        public void Dispose()
        {
            if (_disposed)
            {
                return;
            }
            _disposed = true;
            _workers.Dispose();
        }
    }
}
