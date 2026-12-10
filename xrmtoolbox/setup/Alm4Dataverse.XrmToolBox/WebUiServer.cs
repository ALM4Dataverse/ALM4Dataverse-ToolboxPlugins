using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Alm4Dataverse.XrmToolBox
{
    /// <summary>
    /// Serves the shared React UI from a loopback-only, ephemeral port. A
    /// TcpListener is used instead of HttpListener so the tool never needs a
    /// Windows URL ACL reservation.
    /// </summary>
    internal sealed class WebUiServer : IDisposable
    {
        private static readonly Dictionary<string, string> ContentTypes =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                { ".html", "text/html; charset=utf-8" },
                { ".htm", "text/html; charset=utf-8" },
                { ".js", "text/javascript; charset=utf-8" },
                { ".mjs", "text/javascript; charset=utf-8" },
                { ".css", "text/css; charset=utf-8" },
                { ".json", "application/json; charset=utf-8" },
                { ".map", "application/json; charset=utf-8" },
                { ".svg", "image/svg+xml" },
                { ".png", "image/png" },
                { ".jpg", "image/jpeg" },
                { ".jpeg", "image/jpeg" },
                { ".gif", "image/gif" },
                { ".ico", "image/x-icon" },
                { ".woff", "font/woff" },
                { ".woff2", "font/woff2" },
                { ".ttf", "font/ttf" },
                { ".txt", "text/plain; charset=utf-8" },
            };

        private readonly string _rootPath;
        private readonly string _rootWithSeparator;
        private readonly TcpListener _listener;
        private readonly CancellationTokenSource _cancellation = new CancellationTokenSource();
        private Task? _acceptLoop;
        private bool _disposed;

        public WebUiServer(string rootPath)
        {
            if (string.IsNullOrWhiteSpace(rootPath))
            {
                throw new ArgumentException("The web UI root path is required.", nameof(rootPath));
            }
            if (!Directory.Exists(rootPath))
            {
                throw new DirectoryNotFoundException($"The web UI folder was not found: {rootPath}");
            }

            _rootPath = Path.GetFullPath(rootPath);
            _rootWithSeparator = _rootPath.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                                 + Path.DirectorySeparatorChar;
            _listener = new TcpListener(IPAddress.Loopback, 0);
            _listener.Start();
            var port = ((IPEndPoint)_listener.LocalEndpoint).Port;
            RootUrl = $"http://127.0.0.1:{port}/";
        }

        public string RootUrl { get; }

        public void Start()
        {
            _acceptLoop ??= Task.Run(() => AcceptLoopAsync(_cancellation.Token));
        }

        private async Task AcceptLoopAsync(CancellationToken cancellationToken)
        {
            while (!cancellationToken.IsCancellationRequested)
            {
                TcpClient client;
                try
                {
                    client = await _listener.AcceptTcpClientAsync().ConfigureAwait(false);
                }
                catch (ObjectDisposedException)
                {
                    return;
                }
                catch (SocketException) when (cancellationToken.IsCancellationRequested)
                {
                    return;
                }
                catch (SocketException)
                {
                    continue;
                }

                _ = Task.Run(() => HandleClientAsync(client, cancellationToken));
            }
        }

        private async Task HandleClientAsync(TcpClient client, CancellationToken cancellationToken)
        {
            using (client)
            {
                try
                {
                    using var stream = client.GetStream();
                    var request = await ReadRequestAsync(stream, cancellationToken).ConfigureAwait(false);
                    if (request == null)
                    {
                        return;
                    }

                    var (method, target) = request.Value;
                    if (!string.Equals(method, "GET", StringComparison.OrdinalIgnoreCase) &&
                        !string.Equals(method, "HEAD", StringComparison.OrdinalIgnoreCase))
                    {
                        await WriteResponseAsync(stream, 405, "Method Not Allowed", "text/plain; charset=utf-8",
                            Encoding.UTF8.GetBytes("Method not allowed."), false, cancellationToken).ConfigureAwait(false);
                        return;
                    }

                    var path = target.Split('?')[0];
                    var relative = Uri.UnescapeDataString(path).TrimStart('/');
                    if (string.IsNullOrWhiteSpace(relative))
                    {
                        relative = "index.html";
                    }
                    relative = relative.Replace('/', Path.DirectorySeparatorChar);

                    string fullPath;
                    try
                    {
                        fullPath = Path.GetFullPath(Path.Combine(_rootPath, relative));
                    }
                    catch (Exception)
                    {
                        await WriteResponseAsync(stream, 400, "Bad Request", "text/plain; charset=utf-8",
                            Encoding.UTF8.GetBytes("Invalid path."), false, cancellationToken).ConfigureAwait(false);
                        return;
                    }

                    if (!fullPath.StartsWith(_rootWithSeparator, StringComparison.OrdinalIgnoreCase) &&
                        !string.Equals(fullPath, _rootPath, StringComparison.OrdinalIgnoreCase))
                    {
                        await WriteResponseAsync(stream, 403, "Forbidden", "text/plain; charset=utf-8",
                            Encoding.UTF8.GetBytes("Forbidden."), false, cancellationToken).ConfigureAwait(false);
                        return;
                    }

                    if (Directory.Exists(fullPath))
                    {
                        fullPath = Path.Combine(fullPath, "index.html");
                    }

                    if (!File.Exists(fullPath))
                    {
                        await WriteResponseAsync(stream, 404, "Not Found", "text/plain; charset=utf-8",
                            Encoding.UTF8.GetBytes("Not found."), false, cancellationToken).ConfigureAwait(false);
                        return;
                    }

                    var extension = Path.GetExtension(fullPath);
                    var contentType = ContentTypes.TryGetValue(extension, out var known)
                        ? known
                        : "application/octet-stream";
                    var body = File.ReadAllBytes(fullPath);
                    await WriteResponseAsync(stream, 200, "OK", contentType, body,
                        string.Equals(method, "HEAD", StringComparison.OrdinalIgnoreCase), cancellationToken)
                        .ConfigureAwait(false);
                }
                catch (IOException)
                {
                    // The browser may close a connection while assets are loading.
                }
                catch (SocketException)
                {
                    // The browser may close a connection while assets are loading.
                }
                catch (OperationCanceledException)
                {
                    // Shutting down.
                }
            }
        }

        private static async Task<(string Method, string Target)?> ReadRequestAsync(
            NetworkStream stream,
            CancellationToken cancellationToken)
        {
            var buffer = new byte[16 * 1024];
            var length = 0;
            while (length < buffer.Length)
            {
                var read = await stream.ReadAsync(buffer, length, buffer.Length - length, cancellationToken)
                    .ConfigureAwait(false);
                if (read <= 0)
                {
                    return null;
                }
                length += read;

                var text = Encoding.ASCII.GetString(buffer, 0, length);
                var end = text.IndexOf("\r\n\r\n", StringComparison.Ordinal);
                if (end < 0)
                {
                    continue;
                }

                var requestLine = text.Substring(0, end).Split(new[] { "\r\n" }, StringSplitOptions.None)[0];
                var parts = requestLine.Split(' ');
                if (parts.Length < 2)
                {
                    return null;
                }
                return (parts[0], parts[1]);
            }
            return null;
        }

        private static async Task WriteResponseAsync(
            NetworkStream stream,
            int statusCode,
            string statusText,
            string contentType,
            byte[] body,
            bool headOnly,
            CancellationToken cancellationToken)
        {
            var header = new StringBuilder();
            header.Append("HTTP/1.1 ").Append(statusCode).Append(' ').Append(statusText).Append("\r\n");
            header.Append("Content-Type: ").Append(contentType).Append("\r\n");
            header.Append("Content-Length: ").Append(body.Length).Append("\r\n");
            header.Append("Cache-Control: no-store\r\n");
            header.Append("X-Content-Type-Options: nosniff\r\n");
            header.Append("Connection: close\r\n");
            header.Append("\r\n");

            var headerBytes = Encoding.ASCII.GetBytes(header.ToString());
            await stream.WriteAsync(headerBytes, 0, headerBytes.Length, cancellationToken).ConfigureAwait(false);
            if (!headOnly && body.Length > 0)
            {
                await stream.WriteAsync(body, 0, body.Length, cancellationToken).ConfigureAwait(false);
            }
        }

        public void Dispose()
        {
            if (_disposed)
            {
                return;
            }
            _disposed = true;
            try
            {
                _cancellation.Cancel();
            }
            catch
            {
                // Best effort.
            }
            try
            {
                _listener.Stop();
            }
            catch
            {
                // Best effort.
            }
            try
            {
                _acceptLoop?.Wait(TimeSpan.FromSeconds(2));
            }
            catch
            {
                // Best effort.
            }
            _cancellation.Dispose();
        }
    }
}
