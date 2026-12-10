using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Alm4Dataverse.Toolbox;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Alm4Dataverse.XrmToolBox.Worker
{
    internal sealed class JsonRpcNotificationEventArgs : EventArgs
    {
        public JsonRpcNotificationEventArgs(string method, JToken? parameters)
        {
            Method = method;
            Parameters = parameters;
        }

        public string Method { get; }

        public JToken? Parameters { get; }
    }

    /// <summary>
    /// Speaks the worker's header-delimited JSON-RPC protocol over stdio. The
    /// worker is the same .NET 10 tool used by Power Platform ToolBox.
    /// </summary>
    internal sealed class JsonRpcStdioClient : IDisposable
    {
        private static readonly Encoding Utf8 = new UTF8Encoding(false);
        private readonly object _writeGate = new object();
        private readonly ConcurrentDictionary<long, TaskCompletionSource<JToken?>> _pending =
            new ConcurrentDictionary<long, TaskCompletionSource<JToken?>>();
        private readonly StringBuilder _standardError = new StringBuilder();
        private readonly Action<string>? _log;
        private readonly CancellationTokenSource _readerCancellation = new CancellationTokenSource();
        private Process? _process;
        private Task? _outputReader;
        private Task? _errorReader;
        private long _nextId;
        private bool _disposed;

        public JsonRpcStdioClient(Action<string>? log = null)
        {
            _log = log;
        }

        public event EventHandler<JsonRpcNotificationEventArgs>? NotificationReceived;

        public bool HasExited => _process == null || _process.HasExited;

        public async Task StartAsync(ProcessStartInfo startInfo, CancellationToken cancellationToken)
        {
            if (_process != null)
            {
                throw new InvalidOperationException("The JSON-RPC client has already been started.");
            }

            startInfo.UseShellExecute = false;
            startInfo.CreateNoWindow = true;
            startInfo.RedirectStandardInput = true;
            startInfo.RedirectStandardOutput = true;
            startInfo.RedirectStandardError = true;
            startInfo.StandardOutputEncoding = Utf8;
            startInfo.StandardErrorEncoding = Utf8;

            _process = new Process { StartInfo = startInfo, EnableRaisingEvents = true };
            if (!_process.Start())
            {
                throw new SetupWorkerException("The ALM4Dataverse setup worker could not be started.");
            }

            _outputReader = Task.Run(() => ReadOutputAsync(_process.StandardOutput.BaseStream, cancellationToken));
            _errorReader = Task.Run(() => ReadErrorAsync(_process.StandardError, cancellationToken));

            var initialized = await RequestAsync(
                WorkerProtocol.Initialize,
                new JObject
                {
                    ["protocol"] = WorkerProtocol.Protocol,
                    ["protocolVersion"] = WorkerProtocol.ProtocolVersion,
                },
                cancellationToken).ConfigureAwait(false);

            if (initialized is not JObject result ||
                !string.Equals(result.Value<string>("protocol"), WorkerProtocol.Protocol, StringComparison.Ordinal) ||
                result.Value<int?>("protocolVersion") != WorkerProtocol.ProtocolVersion)
            {
                throw new SetupWorkerException("The ALM4Dataverse setup worker rejected the launcher protocol.");
            }
        }

        public async Task<JToken?> RequestAsync(string method, JToken? parameters, CancellationToken cancellationToken)
        {
            if (_process == null || _process.HasExited)
            {
                throw new SetupWorkerException(BuildExitMessage("The ALM4Dataverse setup worker is not running."));
            }

            var id = Interlocked.Increment(ref _nextId);
            var completion = new TaskCompletionSource<JToken?>(TaskCreationOptions.RunContinuationsAsynchronously);
            if (!_pending.TryAdd(id, completion))
            {
                throw new SetupWorkerException("The setup worker request could not be queued.");
            }

            using var registration = cancellationToken.Register(() => completion.TrySetCanceled(cancellationToken));
            try
            {
                var payload = new JObject
                {
                    ["jsonrpc"] = "2.0",
                    ["id"] = id,
                    ["method"] = method,
                };
                if (parameters != null)
                {
                    payload["params"] = parameters;
                }
                WriteMessage(payload);
                return await completion.Task.ConfigureAwait(false);
            }
            finally
            {
                _pending.TryRemove(id, out _);
            }
        }

        public void Notify(string method, JToken? parameters)
        {
            var payload = new JObject
            {
                ["jsonrpc"] = "2.0",
                ["method"] = method,
            };
            if (parameters != null)
            {
                payload["params"] = parameters;
            }
            WriteMessage(payload);
        }

        private void WriteMessage(JObject payload)
        {
            var json = payload.ToString(Formatting.None);
            var body = Utf8.GetBytes(json);
            var header = Utf8.GetBytes($"Content-Length: {body.Length}\r\n\r\n");
            lock (_writeGate)
            {
                var process = _process;
                if (process == null || process.HasExited)
                {
                    throw new SetupWorkerException(BuildExitMessage("The ALM4Dataverse setup worker stopped."));
                }
                var input = process.StandardInput.BaseStream;
                input.Write(header, 0, header.Length);
                input.Write(body, 0, body.Length);
                input.Flush();
            }
        }

        private async Task ReadOutputAsync(Stream stream, CancellationToken cancellationToken)
        {
            var buffer = new byte[64 * 1024];
            var pending = new MemoryStream();
            try
            {
                while (!cancellationToken.IsCancellationRequested && !_readerCancellation.IsCancellationRequested)
                {
                    var read = await stream.ReadAsync(buffer, 0, buffer.Length, cancellationToken).ConfigureAwait(false);
                    if (read <= 0)
                    {
                        break;
                    }
                    pending.Write(buffer, 0, read);
                    await ProcessAvailableMessagesAsync(pending, cancellationToken).ConfigureAwait(false);
                }
            }
            catch (OperationCanceledException)
            {
                // Disposing.
            }
            catch (Exception error)
            {
                FailPending(new SetupWorkerException(BuildExitMessage("The setup worker output could not be read."), error));
            }
            finally
            {
                FailPending(new SetupWorkerException(BuildExitMessage("The setup worker stopped.")));
            }
        }

        private async Task ProcessAvailableMessagesAsync(MemoryStream pending, CancellationToken cancellationToken)
        {
            while (true)
            {
                var bytes = pending.ToArray();
                var headerEnd = IndexOf(bytes, Encoding.ASCII.GetBytes("\r\n\r\n"));
                if (headerEnd < 0)
                {
                    return;
                }

                var header = Encoding.ASCII.GetString(bytes, 0, headerEnd);
                var contentLength = ReadContentLength(header);
                if (!contentLength.HasValue)
                {
                    pending.SetLength(0);
                    return;
                }

                var messageLength = headerEnd + 4 + contentLength.Value;
                if (bytes.Length < messageLength)
                {
                    return;
                }

                var body = Encoding.UTF8.GetString(bytes, (int)(headerEnd + 4), (int)contentLength.Value);
                var remaining = new MemoryStream();
                remaining.Write(bytes, (int)messageLength, (int)(bytes.Length - messageLength));
                pending.SetLength(0);
                pending.Write(remaining.ToArray(), 0, (int)remaining.Length);

                JObject message;
                try
                {
                    message = JObject.Parse(body);
                }
                catch (Exception error)
                {
                    _log?.Invoke($"Ignoring a malformed setup worker message: {error.Message}");
                    continue;
                }

                var messageId = message["id"];
                if (messageId != null && messageId.Type != JTokenType.Null)
                {
                    var id = message.Value<long?>("id");
                    if (id.HasValue && _pending.TryRemove(id.Value, out var completion))
                    {
                        var error = message["error"];
                        if (error != null && error.Type != JTokenType.Null)
                        {
                            var messageText = error is JObject errorObject
                                ? errorObject.Value<string>("message") ?? error.ToString(Formatting.None)
                                : error.ToString(Formatting.None);
                            completion.TrySetException(new SetupWorkerException(messageText));
                        }
                        else
                        {
                            completion.TrySetResult(message["result"]);
                        }
                    }
                }
                else
                {
                    var method = message.Value<string>("method");
                    if (!string.IsNullOrWhiteSpace(method))
                    {
                        try
                        {
                            NotificationReceived?.Invoke(this, new JsonRpcNotificationEventArgs(method!, message["params"]));
                        }
                        catch (Exception error)
                        {
                            _log?.Invoke($"A setup worker notification handler failed: {error.Message}");
                        }
                    }
                }

                await Task.Yield();
                cancellationToken.ThrowIfCancellationRequested();
            }
        }

        private async Task ReadErrorAsync(StreamReader reader, CancellationToken cancellationToken)
        {
            try
            {
                while (!cancellationToken.IsCancellationRequested)
                {
                    var line = await reader.ReadLineAsync().ConfigureAwait(false);
                    if (line == null)
                    {
                        break;
                    }
                    if (!string.IsNullOrWhiteSpace(line))
                    {
                        lock (_standardError)
                        {
                            if (_standardError.Length < 16 * 1024)
                            {
                                _standardError.AppendLine(line);
                            }
                        }
                    }
                }
            }
            catch (ObjectDisposedException)
            {
                // Disposing.
            }
            catch (IOException)
            {
                // Disposing.
            }
        }

        private void FailPending(Exception error)
        {
            foreach (var pair in _pending)
            {
                if (_pending.TryRemove(pair.Key, out var completion))
                {
                    completion.TrySetException(error);
                }
            }
        }

        private string BuildExitMessage(string prefix)
        {
            string stderr;
            lock (_standardError)
            {
                stderr = _standardError.ToString().Trim();
            }
            return stderr.Length == 0 ? prefix : $"{prefix}{Environment.NewLine}{stderr}";
        }

        private static long? ReadContentLength(string header)
        {
            foreach (var line in header.Split(new[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries))
            {
                var separator = line.IndexOf(':');
                if (separator <= 0)
                {
                    continue;
                }
                var name = line.Substring(0, separator).Trim();
                if (!string.Equals(name, "Content-Length", StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
                var value = line.Substring(separator + 1).Trim();
                if (long.TryParse(value, out var length) && length >= 0)
                {
                    return length;
                }
            }
            return null;
        }

        private static int IndexOf(byte[] haystack, byte[] needle)
        {
            if (needle.Length == 0 || haystack.Length < needle.Length)
            {
                return -1;
            }
            for (var index = 0; index <= haystack.Length - needle.Length; index++)
            {
                var matched = true;
                for (var offset = 0; offset < needle.Length; offset++)
                {
                    if (haystack[index + offset] != needle[offset])
                    {
                        matched = false;
                        break;
                    }
                }
                if (matched)
                {
                    return index;
                }
            }
            return -1;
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
                _readerCancellation.Cancel();
            }
            catch
            {
                // Best effort.
            }

            var process = _process;
            if (process != null)
            {
                try
                {
                    if (!process.HasExited)
                    {
                        process.StandardInput.Close();
                    }
                }
                catch
                {
                    // Best effort.
                }

                try
                {
                    if (!process.WaitForExit(3000))
                    {
                        process.Kill();
                        process.WaitForExit(3000);
                    }
                }
                catch
                {
                    // Best effort.
                }

                try
                {
                    process.Dispose();
                }
                catch
                {
                    // Best effort.
                }
            }

            FailPending(new SetupWorkerException("The setup worker session was closed."));
            _readerCancellation.Dispose();
        }
    }
}
