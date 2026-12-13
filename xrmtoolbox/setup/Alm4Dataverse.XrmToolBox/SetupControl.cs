using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using Alm4Dataverse.Toolbox;
using Alm4Dataverse.XrmToolBox.Worker;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using XrmToolBox.Extensibility;
using XrmToolBox.Extensibility.Interfaces;

namespace Alm4Dataverse.XrmToolBox
{
    /// <summary>
    /// XrmToolBox tab that hosts the shared ALM4Dataverse React UI in WebView2.
    /// </summary>
    public sealed class SetupControl : PluginControlBase, ISettingsPlugin
    {
        private readonly PluginSettingsStore _settings = new PluginSettingsStore();
        private WebView2? _webView;
        private WebUiServer? _server;
        private HostBridge? _bridge;
        private System.Windows.Forms.Timer? _themeTimer;
        private bool _loaded;
        private bool _disposed;

        private string _lastTheme = HostBridge.ReadTheme();

        public SetupControl()
        {
            AutoScaleMode = AutoScaleMode.Dpi;
            BackColor = Color.White;
            TabIcon = LoadImage("small.png");
            Load += SetupControl_Load;
        }

        public void ShowInfo(string message)
        {
            ShowInfoNotification(message, null);
        }

        public void ShowWarning(string message)
        {
            ShowWarningNotification(message, null);
        }

        public void ShowError(string message)
        {
            ShowErrorNotification(message, null);
        }

        public void ShowSettings()
        {
            using var form = new Form
            {
                Text = "ALM4Dataverse settings",
                StartPosition = FormStartPosition.CenterParent,
                FormBorderStyle = FormBorderStyle.FixedDialog,
                MinimizeBox = false,
                MaximizeBox = false,
                ShowInTaskbar = false,
                ClientSize = new Size(620, 190),
                Font = Font,
            };

            var label = new Label
            {
                Text = "Setup worker NuGet source",
                AutoSize = true,
                Location = new Point(16, 16),
            };
            var help = new Label
            {
                Text = "Leave empty to use nuget.org. Enter a NuGet v3 service index or a local feed folder to use a private source.",
                AutoSize = false,
                Size = new Size(588, 34),
                Location = new Point(16, 38),
                ForeColor = SystemColors.GrayText,
            };
            var source = new TextBox
            {
                Text = _settings.WorkerNuGetSource ?? string.Empty,
                Location = new Point(16, 78),
                Width = 588,
            };
            var clearCache = new Button
            {
                Text = "Clear worker cache",
                Location = new Point(16, 116),
                Width = 150,
            };
            clearCache.Click += (_, _) =>
            {
                if (MessageBox.Show(
                        form,
                        "Delete the cached setup worker packages? The next setup will download them again.",
                        "ALM4Dataverse",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Question) != DialogResult.Yes)
                {
                    return;
                }
                try
                {
                    WorkerPackageInstaller.ClearCache();
                    MessageBox.Show(form, "The worker cache has been cleared.", "ALM4Dataverse",
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                catch (Exception error)
                {
                    MessageBox.Show(form, $"The worker cache could not be cleared: {error.Message}", "ALM4Dataverse",
                        MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            };

            var ok = new Button
            {
                Text = "OK",
                DialogResult = DialogResult.OK,
                Location = new Point(436, 150),
                Width = 80,
            };
            var cancel = new Button
            {
                Text = "Cancel",
                DialogResult = DialogResult.Cancel,
                Location = new Point(524, 150),
                Width = 80,
            };
            ok.Click += (_, _) =>
            {
                try
                {
                    _settings.WorkerNuGetSource = source.Text;
                }
                catch (Exception error)
                {
                    MessageBox.Show(form, $"The setting could not be saved: {error.Message}", "ALM4Dataverse",
                        MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    form.DialogResult = DialogResult.None;
                }
            };

            form.Controls.AddRange(new Control[] { label, help, source, clearCache, ok, cancel });
            form.AcceptButton = ok;
            form.CancelButton = cancel;
            form.ShowDialog(this);
        }

        private async void SetupControl_Load(object sender, EventArgs e)
        {
            if (_loaded)
            {
                return;
            }
            _loaded = true;
            await InitializeWebViewAsync();
        }

        private async Task InitializeWebViewAsync()
        {
            try
            {
                var uiPath = ResolveUiPath();
                if (uiPath == null)
                {
                    ShowUiMissingError();
                    return;
                }

                _server = new WebUiServer(uiPath);
                _server.Start();

                _bridge = new HostBridge(this, _settings, message => LogInfo(message));
                _webView = new WebView2
                {
                    Dock = DockStyle.Fill,
                };
                Controls.Add(_webView);

                var userDataFolder = GetUserDataFolder();
                var options = new CoreWebView2EnvironmentOptions();
                var debugPort = Environment.GetEnvironmentVariable("ALM4D_XRMTB_DEBUG_PORT");
                if (int.TryParse(debugPort, out var port) && port > 0)
                {
                    options.AdditionalBrowserArguments = $"--remote-debugging-port={port}";
                }

                var environment = await CoreWebView2Environment.CreateAsync(null, userDataFolder, options);
                await _webView.EnsureCoreWebView2Async(environment);
                var core = _webView.CoreWebView2;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDevToolsEnabled = int.TryParse(debugPort, out var devToolsPort) && devToolsPort > 0;
                core.Settings.AreDefaultContextMenusEnabled = true;
                core.WebMessageReceived += WebView_WebMessageReceived;
                core.ProcessFailed += (_, args) => LogError($"The embedded ALM4Dataverse UI stopped: {args.ProcessFailedKind}.");
                core.NavigationCompleted += (_, args) =>
                {
                    if (!args.IsSuccess)
                    {
                        LogError($"The embedded ALM4Dataverse UI could not load: {args.WebErrorStatus}.");
                    }
                };

                var shim = LoadEmbeddedText("Alm4Dataverse.XrmToolBox.HostShim.js");
                await core.AddScriptToExecuteOnDocumentCreatedAsync(shim);
                _bridge.Attach(core);
                core.Navigate(_server.RootUrl);
                StartThemeWatcher();
            }
            catch (Exception error)
            {
                LogError($"The ALM4Dataverse XrmToolBox tool could not start: {error}");
                ShowWebViewError(error.Message);
            }
        }

        private void WebView_WebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            _bridge?.Handle(e.WebMessageAsJson);
        }

        private void StartThemeWatcher()
        {
            _themeTimer = new System.Windows.Forms.Timer { Interval = 1500 };
            _themeTimer.Tick += (_, _) =>
            {
                var theme = HostBridge.ReadTheme();
                if (string.Equals(theme, _lastTheme, StringComparison.Ordinal))
                {
                    return;
                }
                _lastTheme = theme;
                _bridge?.NotifyThemeChanged(theme);
            };
            _themeTimer.Start();
        }

        private void ShowUiMissingError()
        {
            LogError("The ALM4Dataverse web UI folder was not found next to the XrmToolBox plugin.");
            ShowWebViewError(
                "The ALM4Dataverse web UI folder was not found next to the plugin. Reinstall the tool package.");
        }

        private void ShowWebViewError(string message)
        {
            var html = "<!doctype html><html><head><meta charset=\"utf-8\"><style>" +
                       "body{font-family:Segoe UI,sans-serif;margin:40px;color:#1f2937;background:#fff}" +
                       "h1{font-size:20px}code{background:#f3f4f6;padding:2px 5px;border-radius:4px}" +
                       "</style></head><body><h1>ALM4Dataverse could not start</h1><p>" +
                       System.Net.WebUtility.HtmlEncode(message) +
                       "</p><p>Check that the Microsoft Edge WebView2 Runtime and the .NET 10 runtime are installed.</p>" +
                       "<p>See the <a href=\"https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/xrmtoolbox/setup/README.md\">tool documentation</a>.</p>" +
                       "</body></html>";

            try
            {
                if (_webView == null)
                {
                    _webView = new WebView2 { Dock = DockStyle.Fill };
                    Controls.Add(_webView);
                }
                if (_webView.CoreWebView2 != null)
                {
                    _webView.NavigateToString(html);
                    return;
                }
            }
            catch
            {
                // Fall through to the native fallback below.
            }

            try
            {
                if (_webView != null)
                {
                    Controls.Remove(_webView);
                    _webView.Dispose();
                    _webView = null;
                }
            }
            catch
            {
                // Best effort.
            }
            Controls.Add(new Label
            {
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleCenter,
                Padding = new Padding(32),
                Text = "ALM4Dataverse could not start.\r\n\r\n" + message +
                       "\r\n\r\nCheck that the Microsoft Edge WebView2 Runtime and the .NET 10 runtime are installed.",
            });
        }

        public override void ClosingPlugin(PluginCloseInfo info)
        {
            if (_bridge != null && (_bridge.PreventClose || _bridge.HasActiveSetup))
            {
                var result = MessageBox.Show(
                    this,
                    "ALM4Dataverse setup or the dashboard is still running. Closing this tool stops the local setup host.\r\n\r\nDo you want to close?",
                    "ALM4Dataverse",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Warning);
                if (result != DialogResult.Yes)
                {
                    info.Cancel = true;
                    return;
                }
            }

            DisposeHostedResources();
            base.ClosingPlugin(info);
        }

        private void DisposeHostedResources()
        {
            try
            {
                _themeTimer?.Stop();
                _themeTimer?.Dispose();
            }
            catch
            {
                // Best effort.
            }
            _themeTimer = null;

            try
            {
                _bridge?.Dispose();
            }
            catch
            {
                // Best effort.
            }
            _bridge = null;

            try
            {
                _server?.Dispose();
            }
            catch
            {
                // Best effort.
            }
            _server = null;

            try
            {
                if (_webView != null)
                {
                    Controls.Remove(_webView);
                    _webView.Dispose();
                }
            }
            catch
            {
                // Best effort.
            }
            _webView = null;
        }

        protected override void Dispose(bool disposing)
        {
            if (!_disposed)
            {
                _disposed = true;
                if (disposing)
                {
                    DisposeHostedResources();
                }
            }
            base.Dispose(disposing);
        }

        private static string? ResolveUiPath()
        {
            var assemblyDirectory = Path.GetDirectoryName(typeof(SetupControl).Assembly.Location)
                                    ?? AppDomain.CurrentDomain.BaseDirectory;
            var candidates = new[]
            {
                Path.Combine(assemblyDirectory, "Alm4Dataverse.XrmToolBox", "ui"),
                Path.Combine(assemblyDirectory, "ui"),
                Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Plugins", "Alm4Dataverse.XrmToolBox", "ui"),
                Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ui"),
            };
            return candidates.FirstOrDefault(Directory.Exists);
        }

        private static string GetUserDataFolder()
        {
            var overridePath = Environment.GetEnvironmentVariable("ALM4D_XRMTB_WEBVIEW2_DATA");
            if (!string.IsNullOrWhiteSpace(overridePath))
            {
                var overridden = Path.GetFullPath(overridePath.Trim());
                Directory.CreateDirectory(overridden);
                return overridden;
            }

            var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (string.IsNullOrWhiteSpace(local))
            {
                local = Path.GetTempPath();
            }
            var path = Path.Combine(local, "ALM4Dataverse", "XrmToolBox", "WebView2");
            Directory.CreateDirectory(path);
            return path;
        }

        private static string LoadEmbeddedText(string name)
        {
            using var stream = typeof(SetupControl).Assembly.GetManifestResourceStream(name);
            if (stream == null)
            {
                throw new InvalidOperationException($"The embedded resource '{name}' was not found.");
            }
            using var reader = new StreamReader(stream);
            return reader.ReadToEnd();
        }

        private static Image? LoadImage(string fileName)
        {
            using var stream = typeof(SetupControl).Assembly
                .GetManifestResourceStream($"Alm4Dataverse.XrmToolBox.Assets.{fileName}");
            if (stream == null)
            {
                return null;
            }
            using var image = Image.FromStream(stream);
            return new Bitmap(image);
        }
    }
}
