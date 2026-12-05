import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Host, HostWorkerSession } from "../src/api/pptb";
import type { LauncherOperationResult, Provider, SetupStatus } from "../src/types";
import { folderTarget } from "../src/state/targets";
import { useSetupController } from "../src/state/useSetupController";
import { PrepareView } from "../src/views/PrepareView";

afterEach(cleanup);

function repositoryResult(provider: Provider): LauncherOperationResult {
    return {
        schemaVersion: 1,
        product: "ALM4Dataverse",
        operation: "ListRepositories",
        provider,
        signedIn: true,
        account: provider === "github" ? "github-user" : "azdo-user",
        repositories: [
            {
                id: `${provider}-repository`,
                name: provider === "github" ? "owner/repository" : "org / project / repository",
                organization: provider === "github" ? null : "org",
                project: provider === "github" ? null : "project",
                repository: "repository",
                defaultBranch: "main",
            },
        ],
        error: null,
    };
}

function PrepareHarness({ host }: { host: Host }) {
    const controller = useSetupController(host);
    return <PrepareView controller={controller} />;
}

function createFakeHost(options: { failLastPlanWrite?: boolean; failStop?: boolean } = {}) {
    const repositoryProviders: Provider[] = [];
    const settings = new Map<string, unknown>();

    const session: HostWorkerSession = {
        ready: Promise.resolve(),
        async request<T>(method: string, params?: unknown): Promise<T> {
            switch (method) {
                case "repositories/list": {
                    const provider = (params as { provider: Provider }).provider;
                    repositoryProviders.push(provider);
                    return repositoryResult(provider) as T;
                }
                case "release/resolve":
                    return {
                        version: "1.0.0",
                        tag: "v1.0.0",
                        provider: "github",
                        assetName: "setup-github.ps1",
                        assetUrl: "https://example.invalid/setup-github.ps1",
                        sha256: "digest",
                        publishedAt: null,
                    } as T;
                case "setup/start":
                    return {
                        pid: 100,
                        url: "http://127.0.0.1:4321/?token=0123456789abcdef0123456789abcdef",
                        provider: "github",
                        setupVersion: "1.0.0",
                        scriptPath: "/tmp/setup-github.ps1",
                        workingDirectory: "/tmp/target",
                    } as T;
                case "setup/status": {
                    const status: SetupStatus = {
                        running: true,
                        exitCode: null,
                        url: "http://127.0.0.1:4321/?token=0123456789abcdef0123456789abcdef",
                        setupVersion: "1.0.0",
                        provider: "github",
                        scriptPath: "/tmp/setup-github.ps1",
                        launcherMode: "Full",
                        launcherResult: null,
                        lastError: null,
                        handshake: null,
                    };
                    return status as T;
                }
                default:
                    throw new Error(`Unexpected worker method ${method}`);
            }
        },
        async notify(): Promise<void> {},
        async stop(): Promise<void> {
            if (options.failStop) {
                throw new Error("the process is still running");
            }
        },
        async dispose(): Promise<void> {},
    };

    const host = {
        kind: "desktop",
        isAvailable: true,
        isDesktop: true,
        async getTheme() {
            return "light" as const;
        },
        async chooseFolder() {
            return "/tmp/target";
        },
        async copyText() {},
        async openExternal() {},
        async notify() {},
        async guardClose() {},
        async releaseClose() {},
        async readHandshake() {
            return { handshake: null, error: null, path: "/tmp/target/.alm4dataverse/setup-host.json" };
        },
        async checkCommand() {
            return true;
        },
        async getConnections() {
            return [];
        },
        async connectWorker() {
            return session;
        },
        async getSetting<T>(key: string) {
            return settings.get(key) as T | undefined;
        },
        async setSetting(key: string, value: unknown) {
            if (options.failLastPlanWrite && key === "lastPlan") {
                throw new Error("settings are unavailable");
            }
            settings.set(key, value);
        },
    } as Host;

    return { host, repositoryProviders, settings };
}

describe("useSetupController targets", () => {
    it("loads repositories for the provider selected in the active tab", async () => {
        const { host, repositoryProviders } = createFakeHost();
        render(<PrepareHarness host={host} />);

        await waitFor(() => expect(repositoryProviders).toEqual(["github"]));
        fireEvent.click(screen.getByRole("radio", { name: "Azure DevOps" }));

        await waitFor(() => expect(repositoryProviders).toEqual(["github", "azdo"]));
    });

    it("keeps a started setup visible when saving the last plan fails", async () => {
        const { host } = createFakeHost({ failLastPlanWrite: true });
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.start(folderTarget("github", "/tmp/target"));
        });

        expect(hook.result.current.state.phase).toBe("setup");
        expect(hook.result.current.state.error).toBeNull();

        await act(async () => {
            await hook.result.current.stop();
        });
    });

    it("keeps a failed stop visible and retryable", async () => {
        const { host } = createFakeHost({ failStop: true });
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.start(folderTarget("github", "/tmp/target"));
        });
        expect(hook.result.current.state.phase).toBe("setup");

        await act(async () => {
            await hook.result.current.stop();
        });

        expect(hook.result.current.state.phase).toBe("error");
        expect(hook.result.current.state.error).toContain("could not be stopped");
    });
});
