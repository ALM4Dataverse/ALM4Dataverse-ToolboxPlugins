import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { StrictMode, useEffect } from "react";
import { afterEach, describe, expect, it } from "vitest";
import packageJson from "../package.json";
import type { Host, HostWorkerSession } from "../src/api/pptb";
import type { LauncherOperationResult, Provider, ReleaseOption, SetupPrerequisiteCheck, SetupStartRequest, SetupStatus } from "../src/types";
import { folderTarget, repositoryTarget } from "../src/state/targets";
import { useSetupController, type SetupController } from "../src/state/useSetupController";
import { PrepareView } from "../src/views/PrepareView";
import { SetupView } from "../src/views/SetupView";
import { StartingView } from "../src/views/StartingView";
import { WorkerWelcomeView } from "../src/views/WorkerWelcomeView";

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
    useEffect(() => {
        void controller.authorizeWorker();
    }, [controller.authorizeWorker]);
    return <PrepareView controller={controller} />;
}

function SetupFlowHarness({
    host,
    onController,
}: {
    host: Host;
    onController: (controller: SetupController) => void;
}) {
    const controller = useSetupController(host);
    useEffect(() => onController(controller), [controller, onController]);
    useEffect(() => {
        void controller.authorizeWorker();
    }, [controller.authorizeWorker]);
    return (
        <>
            <PrepareView controller={controller} />
            <SetupView controller={controller} />
        </>
    );
}

function ControllerHarness({
    host,
    onController,
}: {
    host: Host;
    onController: (controller: SetupController) => void;
}) {
    const controller = useSetupController(host);
    useEffect(() => onController(controller), [controller, onController]);
    useEffect(() => {
        void controller.authorizeWorker();
    }, [controller.authorizeWorker]);
    return null;
}

function PermissionHarness({ host }: { host: Host }) {
    const controller = useSetupController(host);
    if (!controller.workerAuthorizationChecked) {
        return <p role="status">Checking saved worker permission…</p>;
    }
    return controller.workerAuthorized ? <div data-testid="worker-authorized">Setup is ready</div> : <WorkerWelcomeView controller={controller} />;
}

function setupHandshake(provider: Provider, applicationRepository: string): NonNullable<SetupStatus["handshake"]> {
    const token = "0123456789abcdef0123456789abcdef";
    return {
        schemaVersion: 1,
        product: "ALM4Dataverse",
        provider,
        setupVersion: "1.0.0",
        sharedRef: "stable",
        browserAccess: "Local",
        url: `http://127.0.0.1:4321/?token=${token}`,
        token,
        port: 4321,
        pid: 100,
        workingDirectory: "/tmp/target",
        applicationRepository,
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        finished: false,
        cancelled: false,
        error: null,
        result: null,
    };
}

function createFakeHost(options: {
    failLastPlanWrite?: boolean;
    failStop?: boolean;
    setupStartError?: string;
    workerConnectError?: string;
    setupStatus?: Partial<SetupStatus>;
    setupOutput?: string[];
    signInResultAccount?: string;
    workerConsentVersion?: string;
    blockRepositoryList?: boolean;
    sharedSourceConfiguration?: {
        exists: boolean;
        provider: string | null;
        repository: string | null;
        ref: string | null;
        targetOrganization?: string | null;
        targetProject?: string | null;
    };
} = {}) {
    const repositoryProviders: Provider[] = [];
    const sharedVersionRequests: Array<Record<string, string>> = [];
    const prerequisiteRequests: Array<Record<string, string>> = [];
    const releaseResolveTags: Array<string | undefined> = [];
    const startRequests: SetupStartRequest[] = [];
    const repositoryRequests: Array<Record<string, unknown>> = [];
    const repositoryListCancellations = { count: 0 };
    const settings = new Map<string, unknown>();
    const workerConnections: number[] = [];
    let pendingRepositoryListReject: ((reason: Error) => void) | null = null;
    let pendingRepositoryListTimer: ReturnType<typeof setTimeout> | null = null;
    if (options.workerConsentVersion !== undefined) {
        settings.set("workerConsentAcknowledgedVersion", options.workerConsentVersion);
    }

    const cancelPendingRepositoryList = (): void => {
        if (!pendingRepositoryListReject) {
            return;
        }
        const reject = pendingRepositoryListReject;
        pendingRepositoryListReject = null;
        if (pendingRepositoryListTimer !== null) {
            clearTimeout(pendingRepositoryListTimer);
            pendingRepositoryListTimer = null;
        }
        repositoryListCancellations.count += 1;
        reject(new Error("Repository listing canceled."));
    };

    const session: HostWorkerSession = {
        ready: Promise.resolve(),
        async request<T>(method: string, params?: unknown): Promise<T> {
            switch (method) {
                case "repositories/list": {
                    const repositoryRequest = params as { provider: Provider; preferredUsername?: string };
                    const provider = repositoryRequest.provider;
                    repositoryProviders.push(provider);
                    repositoryRequests.push(repositoryRequest);
                    if (options.blockRepositoryList) {
                        return new Promise<T>((resolve, reject) => {
                            pendingRepositoryListReject = reject;
                            pendingRepositoryListTimer = setTimeout(() => {
                                pendingRepositoryListReject = null;
                                pendingRepositoryListTimer = null;
                                resolve(repositoryResult(provider) as T);
                            }, 100);
                        });
                    }
                    return {
                        ...repositoryResult(provider),
                        account: repositoryRequest.preferredUsername ?? repositoryResult(provider).account,
                    } as T;
                }
                case "release/resolve": {
                    const tag = (params as { tag?: string } | undefined)?.tag;
                    releaseResolveTags.push(tag);
                    return {
                        version: "1.0.0",
                        tag: tag ?? "v1.0.0",
                        provider: "github",
                        assetName: "setup-github.ps1",
                        assetUrl: "https://example.invalid/setup-github.ps1",
                        sha256: "digest",
                        publishedAt: null,
                    } as T;
                }
                case "setup/check-prerequisites": {
                    const provider = (params as { provider: Provider }).provider;
                    prerequisiteRequests.push(params as Record<string, string>);
                    const result: SetupPrerequisiteCheck = {
                        schemaVersion: 1,
                        product: "ALM4Dataverse",
                        operation: "CheckPrerequisites",
                        provider,
                        setupVersion: "1.2.0",
                        setupReleaseTag: "v1.2.0",
                        prerequisites: [
                            { id: "git", name: "Git", command: "git", present: true, setupWillInstall: false },
                            ...(provider === "github"
                                ? [{ id: "gh", name: "GitHub CLI", command: "gh", present: false, setupWillInstall: true }]
                                : []),
                        ],
                    };
                    return result as T;
                }
                case "shared-source/list-refs": {
                    sharedVersionRequests.push(params as Record<string, string>);
                    return [
                        { version: "stable", tag: "stable", kind: "branch", isPrerelease: false, publishedAt: null },
                        { version: "1.0.0", tag: "v1.0.0", kind: "tag", isPrerelease: false, publishedAt: null },
                        { version: "1.1.0-beta.1", tag: "v1.1.0-beta.1", kind: "tag", isPrerelease: true, publishedAt: null },
                    ] as ReleaseOption[] as T;
                }
                case "shared-source/read-config":
                    return (options.sharedSourceConfiguration ?? {
                        exists: false,
                        provider: null,
                        repository: null,
                        ref: null,
                    }) as T;
                case "setup/start":
                    startRequests.push(params as SetupStartRequest);
                    if (options.setupStartError) {
                        throw new Error(options.setupStartError);
                    }
                    return {
                        pid: 100,
                        url: "http://127.0.0.1:4321/?token=0123456789abcdef0123456789abcdef",
                        provider: "github",
                        setupVersion: "1.0.0",
                        scriptPath: "/tmp/setup-github.ps1",
                        workingDirectory: "/tmp/target",
                    } as T;
                case "setup/status": {
                    const latestRequest = startRequests[startRequests.length - 1];
                    const signInResult =
                        options.signInResultAccount && latestRequest?.launcherMode === "signin"
                            ? {
                                  ...repositoryResult(latestRequest.provider),
                                  operation: "SignIn" as const,
                                  account: options.signInResultAccount,
                              }
                            : null;
                    const status: SetupStatus = {
                        running: !options.setupStartError && !signInResult,
                        exitCode: options.setupStartError ? 1 : signInResult ? 0 : null,
                        url: "http://127.0.0.1:4321/?token=0123456789abcdef0123456789abcdef",
                        workingDirectory: "/tmp/target",
                        setupVersion: "1.0.0",
                        provider: "github",
                        scriptPath: "/tmp/setup-github.ps1",
                        launcherMode: signInResult ? "SignIn" : "Full",
                        launcherResult: signInResult,
                        lastError: options.setupStartError ?? null,
                        output: options.setupOutput ?? [],
                        handshake: null,
                        ...options.setupStatus,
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
        async dispose(): Promise<void> {
            cancelPendingRepositoryList();
        },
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
        async getConnections() {
            return [];
        },
        async connectWorker() {
            workerConnections.push(workerConnections.length + 1);
            if (options.workerConnectError) {
                throw new Error(options.workerConnectError);
            }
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

    return {
        host,
        repositoryProviders,
        repositoryRequests,
        repositoryListCancellations,
        sharedVersionRequests,
        prerequisiteRequests,
        releaseResolveTags,
        startRequests,
        settings,
        workerConnections,
    };
}

describe("useSetupController targets", () => {
    it("waits for the user's permission action and remembers consent for this plugin version", async () => {
        const { host, settings, workerConnections } = createFakeHost();
        render(<PermissionHarness host={host} />);

        expect(await screen.findByRole("heading", { name: "Your permission is needed to continue" })).toBeVisible();
        const continueButton = await screen.findByRole("button", { name: "Continue" });
        await waitFor(() => expect(continueButton).toBeEnabled());
        expect(screen.getByText(/downloads the required setup tools to temporary ToolBox files/i)).toBeInTheDocument();
        expect(workerConnections).toHaveLength(0);

        fireEvent.click(continueButton);

        await screen.findByTestId("worker-authorized");
        expect(workerConnections.length).toBeGreaterThan(0);
        await waitFor(() => expect(settings.get("workerConsentAcknowledgedVersion")).toBe(packageJson.version));
    });

    it("skips the welcome when this plugin version already has saved worker consent", async () => {
        const { host } = createFakeHost({ workerConsentVersion: packageJson.version });
        render(<PermissionHarness host={host} />);

        await screen.findByTestId("worker-authorized");
        expect(screen.queryByRole("heading", { name: "Your permission is needed to continue" })).not.toBeInTheDocument();
    });

    it("keeps the initial startup screen active until the first worker checks finish", async () => {
        const { host, repositoryProviders, prerequisiteRequests, sharedVersionRequests } = createFakeHost({
            workerConsentVersion: packageJson.version,
            blockRepositoryList: true,
        });
        const { result } = renderHook(() => useSetupController(host));

        await waitFor(() => expect(result.current.state.repositoryListLoading).toBe(true));
        expect(result.current.startupComplete).toBe(false);

        await waitFor(() => expect(result.current.startupComplete).toBe(true));
        expect(repositoryProviders).toEqual(["github"]);
        expect(prerequisiteRequests).toHaveLength(1);
        expect(sharedVersionRequests).toHaveLength(1);
    });

    it("shows the latest startup line while keeping details collapsed by default", () => {
        const { host } = createFakeHost();
        const { result } = renderHook(() => useSetupController(host));
        render(<StartingView controller={result.current} startup />);

        const details = screen.getByText("What we’re checking").closest("details");
        expect(details).toBeInTheDocument();
        expect(details).not.toHaveAttribute("open");
        expect(screen.getByRole("status")).toHaveTextContent("Preparing the setup worker…");
    });

    it("shows the welcome again when saved consent belongs to another plugin version", async () => {
        const { host, workerConnections } = createFakeHost({ workerConsentVersion: "0.0.0" });
        render(<PermissionHarness host={host} />);

        const continueButton = await screen.findByRole("button", { name: "Continue" });
        await waitFor(() => expect(continueButton).toBeEnabled());
        expect(screen.queryByTestId("worker-authorized")).not.toBeInTheDocument();
        expect(workerConnections).toHaveLength(0);
    });

    it("keeps the welcome visible and does not remember declined worker consent", async () => {
        const { host, settings } = createFakeHost({ workerConnectError: "Native worker consent was declined." });
        render(<PermissionHarness host={host} />);

        const continueButton = await screen.findByRole("button", { name: "Continue" });
        await waitFor(() => expect(continueButton).toBeEnabled());
        fireEvent.click(continueButton);

        expect(await screen.findByRole("alert")).toHaveTextContent("Native worker consent was declined");
        expect(settings.get("workerConsentAcknowledgedVersion")).not.toBe(packageJson.version);
    });

    it("does not start overlapping worker sessions when the tool opens", async () => {
        const { host } = createFakeHost();
        const connectWorker = host.connectWorker.bind(host);
        let workerActive = false;
        let connectionAttempts = 0;
        let alreadyStartedErrors = 0;
        host.connectWorker = async (options) => {
            connectionAttempts += 1;
            if (workerActive) {
                alreadyStartedErrors += 1;
                throw new Error("Worker API: ALREADY_STARTED");
            }
            workerActive = true;
            try {
                const session = await connectWorker(options);
                return {
                    ...session,
                    async dispose(): Promise<void> {
                        try {
                            await session.dispose();
                        } finally {
                            workerActive = false;
                        }
                    },
                };
            } catch (error) {
                workerActive = false;
                throw error;
            }
        };

        render(
            <StrictMode>
                <PrepareHarness host={host} />
            </StrictMode>,
        );

        await waitFor(() => expect(connectionAttempts).toBeGreaterThanOrEqual(3));
        expect(alreadyStartedErrors).toBe(0);
    });

    it("loads repositories for the provider selected in the active tab", async () => {
        const { host, repositoryProviders } = createFakeHost();
        render(<PrepareHarness host={host} />);

        await waitFor(() => expect(repositoryProviders).toEqual(["github"]));
        fireEvent.click(screen.getByRole("radio", { name: "Azure DevOps" }));

        await waitFor(() => expect(repositoryProviders).toEqual(["github", "azdo"]));
    });

    it.each([
        ["github", "GitHub Actions"],
        ["azdo", "Azure DevOps"],
    ] as const)("offers a switch-account action for %s before setup starts", async (provider, providerLabel) => {
        const { host, repositoryProviders, startRequests } = createFakeHost({
            workerConsentVersion: packageJson.version,
        });
        let controller: SetupController | null = null;
        const setController = (value: SetupController): void => {
            controller = value;
        };
        render(<SetupFlowHarness host={host} onController={setController} />);

        if (provider === "azdo") {
            fireEvent.click(screen.getByRole("radio", { name: providerLabel }));
        }
        await waitFor(() => expect(repositoryProviders).toContain(provider));
        const switchButton = await screen.findByRole("button", { name: "Switch account" });
        await waitFor(() => expect(switchButton).toBeEnabled());

        try {
            fireEvent.click(switchButton);
            await waitFor(() => expect(startRequests).toHaveLength(1));
            expect(startRequests[0]).toMatchObject({
                provider,
                launcherMode: "signin",
                switchAccount: true,
            });
        } finally {
            await act(async () => {
                await controller?.stop();
            });
        }
    });

    it("cancels a pending repository listing before launching a saved target", async () => {
        const { host, repositoryProviders, repositoryListCancellations, startRequests } = createFakeHost({
            workerConsentVersion: packageJson.version,
            blockRepositoryList: true,
        });
        let controller: SetupController | null = null;
        const setController = (value: SetupController): void => {
            controller = value;
        };
        render(<ControllerHarness host={host} onController={setController} />);

        await waitFor(() => expect(controller?.workerAuthorized).toBe(true));
        act(() => {
            void controller!.loadRepositories();
        });
        await waitFor(() => expect(repositoryProviders).toEqual(["github"]));

        try {
            await act(async () => {
                await controller!.launchTarget(repositoryTarget("azdo", repositoryResult("azdo").repositories[0]!));
            });

            expect(repositoryListCancellations.count).toBe(1);
            expect(repositoryProviders).toEqual(["github"]);
            expect(startRequests).toHaveLength(1);
            expect(startRequests[0]?.provider).toBe("azdo");
        } finally {
            await act(async () => {
                await controller?.stop();
            });
        }
    });

    it("hides shared-source prereleases until requested", async () => {
        const { host } = createFakeHost();
        render(<PrepareHarness host={host} />);

        const releasePicker = await screen.findByRole("combobox", { name: "Version" });
        await waitFor(() => expect(releasePicker.querySelector('option[value="v1.0.0"]')).not.toBeNull());
        expect(releasePicker.querySelector('option[value="v1.1.0-beta.1"]')).toBeNull();

        fireEvent.click(screen.getByRole("checkbox", { name: "Show prereleases" }));
        await waitFor(() => expect(releasePicker.querySelector('option[value="v1.1.0-beta.1"]')).not.toBeNull());
    });

    it("loads the selected setup release prerequisites and pins that release when starting", async () => {
        const { host, prerequisiteRequests, releaseResolveTags, startRequests } = createFakeHost();
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.authorizeWorker();
        });
        await waitFor(() =>
            expect(hook.result.current.state.prerequisiteCheck?.setupReleaseTag).toBe("v1.2.0"),
        );
        expect(prerequisiteRequests[0]?.["provider"]).toBe("github");

        await act(async () => {
            await hook.result.current.start(folderTarget("github", "/tmp/target"));
        });

        expect(releaseResolveTags).toContain("v1.2.0");
        expect(startRequests[0]?.releaseTag).toBe("v1.2.0");

        await act(async () => {
            await hook.result.current.stop();
        });
    });

    it("passes dashboard mode through to the worker", async () => {
        const { host, startRequests } = createFakeHost();
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.start(folderTarget("github", "/tmp/target"), "dashboard");
        });

        expect(startRequests[0]?.dashboard).toBe(true);
        expect(hook.result.current.state.operation).toBe("dashboard");

        await act(async () => {
            await hook.result.current.stop();
        });
    });

    it("captures setup output when the wizard fails to start", async () => {
        const output = ["[err] Git push failed.", "[err] Branch protection requires a pull request."];
        const { host } = createFakeHost({
            setupStartError: "Setup exited before it started its local wizard (exit code 1).",
            setupOutput: output,
        });
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.start(folderTarget("github", "/tmp/target"));
        });

        expect(hook.result.current.state.phase).toBe("error");
        expect(hook.result.current.state.status?.output).toEqual(output);
    });

    it.each([
        ["github", "owner/new-app"],
        ["azdo", "org/project/new-app"],
    ] as const)("persists a new %s repository from the failure handshake", async (provider, repository) => {
        const { host, settings, startRequests } = createFakeHost({
            setupStatus: {
                running: false,
                exitCode: 1,
                lastError: "Setup stopped before it finished.",
                handshake: setupHandshake(provider, repository),
            },
        });
        const hook = renderHook(() => useSetupController(host));

        act(() => {
            hook.result.current.setProvider(provider);
            hook.result.current.setTargetKind("newRepository");
        });
        await act(async () => {
            await hook.result.current.start();
        });

        expect(hook.result.current.state.phase).toBe("error");
        expect(startRequests[0]?.newRepository).toBe(true);
        await waitFor(() => expect(hook.result.current.state.savedTargets).toHaveLength(1));

        const expectedRepositoryName = provider === "azdo" ? repository.split("/").join(" / ") : repository;
        expect(hook.result.current.state.savedTargets[0]).toMatchObject({
            kind: "repository",
            provider,
            repository: { name: expectedRepositoryName },
        });
        expect(settings.get("savedTargets")).toEqual(hook.result.current.state.savedTargets);
        await act(async () => {
            await hook.result.current.reset();
        });
    });

    it.each([
        ["github", "owner/new-app"],
        ["azdo", "org/project/new-app"],
    ] as const)("persists a new %s repository when worker startup fails", async (provider, repository) => {
        const { host, settings, startRequests } = createFakeHost({
            setupStartError: "Setup exited before it started its local wizard.",
            setupStatus: {
                handshake: setupHandshake(provider, repository),
            },
        });
        const hook = renderHook(() => useSetupController(host));

        act(() => {
            hook.result.current.setProvider(provider);
            hook.result.current.setTargetKind("newRepository");
        });
        await act(async () => {
            await hook.result.current.start();
        });

        expect(hook.result.current.state.phase).toBe("error");
        expect(startRequests[0]?.newRepository).toBe(true);
        await waitFor(() => expect(hook.result.current.state.savedTargets).toHaveLength(1));

        const expectedRepositoryName = provider === "azdo" ? repository.split("/").join(" / ") : repository;
        expect(hook.result.current.state.savedTargets[0]).toMatchObject({
            kind: "repository",
            provider,
            repository: { name: expectedRepositoryName },
        });
        expect(settings.get("savedTargets")).toEqual(hook.result.current.state.savedTargets);
    });

    it("persists the repository identity reported through the embedded wizard bridge", async () => {
        const { host, settings } = createFakeHost();
        let controller: SetupController | null = null;
        const captureController = (value: SetupController) => {
            controller = value;
        };
        render(<SetupFlowHarness host={host} onController={captureController} />);

        fireEvent.click(screen.getByRole("tab", { name: /New repository/ }));
        fireEvent.click(screen.getByRole("button", { name: "Start setup" }));
        const iframe = (await screen.findByTitle("ALM4Dataverse setup wizard")) as HTMLIFrameElement;
        const event = new MessageEvent("message", {
            origin: "http://127.0.0.1:4321",
            source: iframe.contentWindow,
            data: {
                source: "alm4dataverse-setup",
                version: 1,
                type: "state",
                state: { finished: false, provider: "github", repository: "owner/new-app" },
            },
        });

        await act(async () => {
            window.dispatchEvent(event);
        });

        await waitFor(() =>
            expect(settings.get("savedTargets")).toEqual(
                expect.arrayContaining([expect.objectContaining({ kind: "repository", label: "owner/new-app" })]),
            ),
        );
        expect(controller).not.toBeNull();
        await act(async () => {
            await controller?.reset();
        });
    });

    it("uses the standard GitHub source for Azure DevOps pipeline setup by default", async () => {
        const { host, sharedVersionRequests } = createFakeHost();
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.authorizeWorker();
        });
        act(() => {
            hook.result.current.setProvider("azdo");
            hook.result.current.setRepository(repositoryResult("azdo").repositories[0]!);
        });

        await waitFor(() =>
            expect(sharedVersionRequests.some((request) =>
                request["provider"] === "github" &&
                request["repository"] === "ALM4Dataverse/ALM4Dataverse",
            )).toBe(true),
        );
    });

    it("lists Azure Repos versions when an Azure DevOps custom source is selected", async () => {
        const { host, sharedVersionRequests } = createFakeHost();
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.authorizeWorker();
        });
        act(() => {
            hook.result.current.setProvider("azdo");
            hook.result.current.setRepository(repositoryResult("azdo").repositories[0]!);
            hook.result.current.setSharedSourceProvider("azdo");
            hook.result.current.setSharedRepository("ALM4Dataverse");
        });

        await waitFor(() =>
            expect(sharedVersionRequests.some((request) =>
                request["provider"] === "azdo" &&
                request["repository"] === "ALM4Dataverse" &&
                request["organization"] === "org" &&
                request["project"] === "project",
            )).toBe(true),
        );
    });

    it("uses the Azure DevOps context and source defaults from an existing folder", async () => {
        const { host, sharedVersionRequests, startRequests } = createFakeHost({
            sharedSourceConfiguration: {
                exists: true,
                provider: "azdo",
                repository: "fork-automation",
                ref: "v2.0.0",
                targetOrganization: "contoso",
                targetProject: "Platform",
            },
        });
        const hook = renderHook(() => useSetupController(host));
        await act(async () => {
            await hook.result.current.authorizeWorker();
        });
        act(() => {
            hook.result.current.setProvider("azdo");
            hook.result.current.setTargetKind("folder");
        });
        await act(async () => {
            await hook.result.current.chooseFolder();
        });

        await waitFor(() =>
            expect(sharedVersionRequests.some((request) =>
                request["provider"] === "azdo" &&
                request["organization"] === "contoso" &&
                request["project"] === "Platform" &&
                request["repository"] === "fork-automation",
            )).toBe(true),
        );
        await act(async () => {
            await hook.result.current.start(folderTarget("azdo", "/tmp/target"));
        });
        expect(startRequests[0]?.sharedRepository).toBe("fork-automation");
        expect(startRequests[0]?.sharedRepositoryRef).toBe("v2.0.0");
        expect(startRequests[0]?.sharedRepositoryProvider).toBe("azdo");

        await act(async () => {
            await hook.result.current.stop();
        });
    });

    it("uses the selected Azure account when starting setup", async () => {
        const { host, repositoryRequests, startRequests } = createFakeHost({
            workerConsentVersion: packageJson.version,
        });
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.authorizeWorker();
        });
        await waitFor(() => expect(hook.result.current.startupComplete).toBe(true));
        repositoryRequests.length = 0;
        act(() => {
            hook.result.current.setProvider("azdo");
        });
        await act(async () => {
            await hook.result.current.loadRepositories();
        });
        await act(async () => {
            await hook.result.current.start(repositoryTarget("azdo", repositoryResult("azdo").repositories[0]!));
        });

        expect(repositoryRequests[0]?.["preferredUsername"]).toBeUndefined();
        expect(startRequests[0]?.preferredUsername).toBe("azdo-user");
        await act(async () => {
            await hook.result.current.stop();
        });
    });

    it("uses the selected Azure account while repository listing is still pending", async () => {
        const selectedAccount = "selected-azdo-user";
        const { host, repositoryRequests, startRequests } = createFakeHost({
            workerConsentVersion: packageJson.version,
            blockRepositoryList: true,
            signInResultAccount: selectedAccount,
        });
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.authorizeWorker();
        });
        await waitFor(() => expect(hook.result.current.startupComplete).toBe(true));
        repositoryRequests.length = 0;
        act(() => {
            hook.result.current.setProvider("azdo");
        });
        await act(async () => {
            await hook.result.current.signIn(true);
        });
        await waitFor(() => expect(repositoryRequests).toHaveLength(1));

        await act(async () => {
            await hook.result.current.start(repositoryTarget("azdo", repositoryResult("azdo").repositories[0]!));
        });

        expect(startRequests).toHaveLength(2);
        expect(startRequests[0]).toMatchObject({ provider: "azdo", launcherMode: "signin", switchAccount: true });
        expect(startRequests[1]?.preferredUsername).toBe(selectedAccount);
        await act(async () => {
            await hook.result.current.stop();
        });
    });

    it("defaults an existing folder to the shared source recorded in alm-config.psd1", async () => {
        const { host, startRequests } = createFakeHost({
            sharedSourceConfiguration: { exists: true, provider: "github", repository: "fork/automation", ref: "v2.0.0" },
        });
        const hook = renderHook(() => useSetupController(host));

        await act(async () => {
            await hook.result.current.start(folderTarget("github", "/tmp/target"));
        });

        expect(startRequests[0]?.sharedRepository).toBe("fork/automation");
        expect(startRequests[0]?.sharedRepositoryRef).toBe("v2.0.0");
        expect(startRequests[0]?.sharedRepositoryProvider).toBe("github");

        await act(async () => {
            await hook.result.current.stop();
        });
    });

    it("passes user-selected shared source and ref for a fresh target", async () => {
        const { host, startRequests } = createFakeHost();
        const hook = renderHook(() => useSetupController(host));
        act(() => {
            hook.result.current.setSharedRepository("custom/automation");
            hook.result.current.setSharedRepositoryRef("feature/setup");
        });

        await act(async () => {
            await hook.result.current.start(repositoryTarget("github", repositoryResult("github").repositories[0]!));
        });

        expect(startRequests[0]?.sharedRepository).toBe("custom/automation");
        expect(startRequests[0]?.sharedRepositoryRef).toBe("feature/setup");
        expect(startRequests[0]?.sharedRepositoryProvider).toBe("github");

        await act(async () => {
            await hook.result.current.stop();
        });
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
