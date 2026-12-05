import type { Host, HostWorkerSession } from "./pptb";
import type { LauncherOperationResult, Provider, ReleaseInfo, SetupStartRequest, SetupStartResult, SetupStatus } from "../types";

export interface SetupProgress {
    stage: string;
    message: string;
}

export interface SetupWorker {
    resolveRelease(provider: Provider): Promise<ReleaseInfo>;
    start(request: SetupStartRequest): Promise<SetupStartResult>;
    listRepositories(provider: Provider, tenantId?: string, setupScriptPath?: string, pathEntries?: string[]): Promise<LauncherOperationResult>;
    status(): Promise<SetupStatus>;
    stop(): Promise<void>;
    dispose(): Promise<void>;
}

export function describeWorkerError(error: unknown): string {
    const raw = error instanceof Error ? error.message : String(error);
    const message = raw.toLowerCase();

    if (message.includes("package_not_found")) {
        return "The ALM4Dataverse setup worker package was not found. Publish Alm4Dataverse.PowerPlatformToolBox.SetupWorker or update the version in pptb.config.json.";
    }
    if (message.includes("package_invalid")) {
        return "The ALM4Dataverse setup worker package failed validation. Check the worker package and pptb.config.json.";
    }
    if (message.includes("runtime") || message.includes("dotnet")) {
        return "The .NET runtime required by the setup worker was not found. Install the .NET 10 runtime (or later) and try again.";
    }
    if (message.includes("consent") || message.includes("denied")) {
        return "Native worker consent was declined. Allow the ALM4Dataverse setup worker to run, then try again.";
    }
    if (message.includes("powershell") || message.includes("runspace") || message.includes("setup host")) {
        return "The bundled PowerShell setup host could not start. Reinstall the setup worker and try again.";
    }
    if (message.includes("timeout")) {
        return "Setup did not start in time. Check the setup log in the selected folder and try again.";
    }
    if (message.includes("launchermode") || message.includes("launcherresultpath")) {
        return "This ALM4Dataverse setup release does not support repository browsing. Use a newer setup release, or enter the repository manually.";
    }
    return raw || "The ALM4Dataverse setup worker failed to start.";
}

export async function createSetupWorker(host: Host, onProgress: (progress: SetupProgress) => void): Promise<SetupWorker> {
    const session: HostWorkerSession = await host.connectWorker({
        notifications: {
            "setup/progress": (payload) => {
                const value = Array.isArray(payload) ? payload[0] : payload;
                if (typeof value === "object" && value !== null) {
                    const record = value as Record<string, unknown>;
                    const stage = typeof record["stage"] === "string" ? record["stage"] : "working";
                    const message = typeof record["message"] === "string" ? record["message"] : "Working…";
                    onProgress({ stage, message });
                }
            },
        },
    });

    await session.ready;

    return {
        async resolveRelease(provider: Provider): Promise<ReleaseInfo> {
            return session.request<ReleaseInfo>("release/resolve", { provider });
        },
        async start(request: SetupStartRequest): Promise<SetupStartResult> {
            return session.request<SetupStartResult>("setup/start", request);
        },
        async listRepositories(
            provider: Provider,
            tenantId?: string,
            setupScriptPath?: string,
            pathEntries?: string[],
        ): Promise<LauncherOperationResult> {
            const params: Record<string, unknown> = { provider };
            if (tenantId) {
                params["tenantId"] = tenantId;
            }
            if (setupScriptPath) {
                params["setupScriptPath"] = setupScriptPath;
            }
            if (pathEntries?.length) {
                params["pathEntries"] = pathEntries;
            }
            return session.request<LauncherOperationResult>("repositories/list", params);
        },
        async status(): Promise<SetupStatus> {
            return session.request<SetupStatus>("setup/status");
        },
        async stop(): Promise<void> {
            await session.stop();
        },
        async dispose(): Promise<void> {
            await session.dispose();
        },
    };
}
