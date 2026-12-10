namespace Alm4Dataverse.Toolbox
{
    public static class WorkerProtocol
    {
        public const string Protocol = "jsonrpc-stdio-v1";
        public const int ProtocolVersion = 1;

        public const string Initialize = "platform/initialize";
        public const string ResolveRelease = "release/resolve";
        public const string ListSharedRefs = "shared-source/list-refs";
        public const string ReadSharedSourceConfiguration = "shared-source/read-config";
        public const string CheckPrerequisites = "setup/check-prerequisites";
        public const string StartSetup = "setup/start";
        public const string ListRepositories = "repositories/list";
        public const string Status = "setup/status";
        public const string StopSetup = "setup/stop";

        public const string ProgressNotification = "setup/progress";
    }
}
