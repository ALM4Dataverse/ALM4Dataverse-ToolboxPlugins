using Alm4Dataverse.SetupWorker;
using Newtonsoft.Json;
using StreamJsonRpc;

var formatter = new JsonMessageFormatter
{
    JsonSerializer =
    {
        NullValueHandling = NullValueHandling.Include,
    },
};

using var handler = new HeaderDelimitedMessageHandler(Console.OpenStandardOutput(), Console.OpenStandardInput(), formatter);
using var rpc = new JsonRpc(handler);
using var methods = new WorkerMethods(rpc);
rpc.AddLocalRpcTarget(methods);
rpc.StartListening();
Console.Error.WriteLine("ALM4Dataverse setup worker ready; stdout is reserved for JSON-RPC.");
await rpc.Completion;
