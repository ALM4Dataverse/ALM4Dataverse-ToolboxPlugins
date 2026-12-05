import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { parseHandshake } from "../api/handshake";
import { fileNameOf } from "../api/paths";
import { isMacOs } from "../api/platform";
import { createHost } from "../api/pptb";
import type { Host } from "../api/pptb";
import { parseWizardUrl } from "../api/wizardUrl";
import { createSetupWorker, describeWorkerError } from "../api/worker";
import type { SetupWorker } from "../api/worker";
import { buildSetupRequest } from "../commands/setupRequest";
import type { SetupDraft } from "../commands/setupRequest";
import { validateTenantId } from "../commands/setupCommand";
import type { Handshake, LauncherOperationResult, Provider, RepositorySummary, SavedTarget, SetupResult, SetupStartRequest, SetupStartResult, TargetKind, Theme } from "../types";
import {
    folderTarget,
    isSavedTargetArray,
    removeSavedTarget as removeSavedTargetFromList,
    repositoryTarget,
    toggleSavedTargetFavorite,
    upsertSavedTarget,
} from "./targets";
import {
    initialState,
    isLastPlan,
    planFromState,
    setupReducer,
} from "./setupReducer";
import type { LastPlan, SetupState } from "./setupReducer";

export interface SetupController {
    state: SetupState;
    host: Host;
    setTheme(theme: Theme): void;
    setProvider(provider: Provider): void;
    setTargetKind(kind: TargetKind): void;
    setRepository(repository: RepositorySummary | null): void;
    chooseFolder(): Promise<void>;
    setTenantId(value: string): void;
    setRef(value: string): void;
    setPort(value: number | null): void;
    setToolPathEntries(entries: string[]): void;
    loadRepositories(): Promise<void>;
    signIn(): Promise<void>;
    start(target?: SavedTarget): Promise<void>;
    launchTarget(target: SavedTarget): Promise<void>;
    toggleFavorite(id: string): Promise<void>;
    removeTarget(id: string): Promise<void>;
    stop(): Promise<void>;
    reset(): Promise<void>;
    refreshHandshake(): Promise<void>;
    copyText(text: string): Promise<void>;
    openExternal(url: string): Promise<void>;
    completeFromWizard(result: SetupResult): Promise<void>;
}

const POLL_INTERVAL_MS = 2000;

export function useSetupController(hostOverride?: Host): SetupController {
    const defaultHost = useMemo(() => createHost(), []);
    const host = hostOverride ?? defaultHost;
    const [state, dispatch] = useReducer(setupReducer, initialState);

    const stateRef = useRef(state);
    stateRef.current = state;
    const operationRef = useRef<"setup" | "signin">("setup");
    const mountedRef = useRef(true);
    const workerRef = useRef<SetupWorker | null>(null);
    const pollRef = useRef<number | null>(null);
    const guardRef = useRef(false);
    const activeWorkingDirectoryRef = useRef("");
    const repositoryLoadKeyRef = useRef<string | null>(null);
    const repositoryRequestRef = useRef(0);
    const toolPathEntriesRef = useRef<string[]>(initialState.toolPathEntries);
    const toolSettingsReadyRef = useRef<Promise<void> | null>(null);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            if (pollRef.current !== null) {
                window.clearInterval(pollRef.current);
                pollRef.current = null;
            }
        };
    }, []);

    const setTheme = useCallback(
        (theme: Theme): void => {
            dispatch({ type: "theme", theme });
            document.documentElement.dataset["theme"] = theme;
            void host.setSetting("theme", theme);
        },
        [host],
    );

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            const [hostTheme, storedTheme] = await Promise.all([host.getTheme(), host.getSetting<Theme>("theme")]);
            if (cancelled || !mountedRef.current) {
                return;
            }
            const theme = storedTheme === "light" || storedTheme === "dark" ? storedTheme : hostTheme;
            dispatch({ type: "theme", theme });
            document.documentElement.dataset["theme"] = theme;
        })();
        return () => {
            cancelled = true;
        };
    }, [host]);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            const plan = await host.getSetting<LastPlan>("lastPlan");
            if (!cancelled && mountedRef.current && isLastPlan(plan)) {
                dispatch({ type: "restorePlan", plan });
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [host]);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            const targets = await host.getSetting<unknown>("savedTargets");
            if (!cancelled && mountedRef.current && isSavedTargetArray(targets)) {
                dispatch({ type: "savedTargets", targets });
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [host]);

    const ensureSettingsLoaded = useCallback(async (): Promise<void> => {
        if (!toolSettingsReadyRef.current) {
            toolSettingsReadyRef.current = (async () => {
                let stored: unknown;
                try {
                    stored = await host.getSetting<unknown>("toolPathEntries");
                } catch {
                    // Settings are optional; setup can still use the auto-detected paths.
                }
                const entries = Array.isArray(stored)
                    ? stored.filter((entry): entry is string => typeof entry === "string")
                    : [];
                toolPathEntriesRef.current = entries;
                if (mountedRef.current) {
                    dispatch({ type: "toolPathEntries", entries });
                }
            })();
        }
        await toolSettingsReadyRef.current;
    }, [host]);

    useEffect(() => {
        void ensureSettingsLoaded();
    }, [ensureSettingsLoaded]);

    const persistTargets = useCallback(
        async (targets: SavedTarget[]): Promise<void> => {
            dispatch({ type: "savedTargets", targets });
            try {
                await host.setSetting("savedTargets", targets);
            } catch {
                // A target list is a convenience; setup must still run when settings are unavailable.
            }
        },
        [host],
    );

    const setToolPathEntries = useCallback(
        (entries: string[]): void => {
            const normalized = entries.map((entry) => entry.trim()).filter(Boolean);
            toolPathEntriesRef.current = normalized;
            dispatch({ type: "toolPathEntries", entries: normalized });
            void host.setSetting("toolPathEntries", normalized);
        },
        [host],
    );

    const saveUsedTarget = useCallback(
        async (target: SavedTarget): Promise<void> => {
            const current = stateRef.current.savedTargets;
            await persistTargets(upsertSavedTarget(current, { ...target, lastUsedAt: new Date().toISOString() }));
        },
        [persistTargets],
    );

    const releaseGuard = useCallback(async (): Promise<void> => {
        if (!guardRef.current) {
            return;
        }
        guardRef.current = false;
        try {
            await host.releaseClose();
        } catch {
            // The tool may already be closing; the guard is best-effort.
        }
    }, [host]);

    const stopPolling = useCallback((): void => {
        if (pollRef.current !== null) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
        }
    }, []);

    const finish = useCallback(
        async (result: SetupResult | null, handshake: Handshake | null): Promise<void> => {
            stopPolling();
            await releaseGuard();
            if (!mountedRef.current) {
                return;
            }
            dispatch({ type: "finish", result, handshake });
        },
        [releaseGuard, stopPolling],
    );

    const localScriptFor = useCallback(
        async (provider: Provider): Promise<string | undefined> => {
            const localSetupScripts = await host.getSetting<Partial<Record<Provider, string>>>("localSetupScripts");
            return localSetupScripts?.[provider] ?? (await host.getSetting<string>("localSetupScriptPath"));
        },
        [host],
    );

    const loadRepositoriesInternal = useCallback(
        async (provider: Provider, tenantId: string): Promise<void> => {
            const loadKey = `${provider}:${tenantId}`;
            if (repositoryLoadKeyRef.current === loadKey) {
                return;
            }
            repositoryLoadKeyRef.current = loadKey;
            const requestId = ++repositoryRequestRef.current;
            dispatch({ type: "repositoryListStart" });
            let worker: SetupWorker | null = null;
            try {
                await ensureSettingsLoaded();
                const setupScriptPath = await localScriptFor(provider);
                worker = await createSetupWorker(host, () => undefined);
                const result: LauncherOperationResult = await worker.listRepositories(
                    provider,
                    tenantId || undefined,
                    setupScriptPath,
                    toolPathEntriesRef.current,
                );
                if (mountedRef.current && repositoryRequestRef.current === requestId) {
                    dispatch({ type: "repositoryList", result });
                }
            } catch (error) {
                if (mountedRef.current && repositoryRequestRef.current === requestId) {
                    dispatch({
                        type: "repositoryListError",
                        message: describeWorkerError(error),
                    });
                }
            } finally {
                if (repositoryLoadKeyRef.current === loadKey) {
                    repositoryLoadKeyRef.current = null;
                }
                try {
                    await worker?.dispose();
                } catch {
                    // Best effort.
                }
            }
        },
        [ensureSettingsLoaded, host, localScriptFor],
    );

    const loadRepositories = useCallback(async (): Promise<void> => {
        const current = stateRef.current;
        if (current.targetKind !== "repository") {
            return;
        }
        let tenantId = "";
        try {
            tenantId = validateTenantId(current.tenantId);
        } catch (error) {
            dispatch({ type: "repositoryListError", message: error instanceof Error ? error.message : "The tenant is invalid." });
            return;
        }
        await loadRepositoriesInternal(current.provider, tenantId);
    }, [loadRepositoriesInternal]);

    const poll = useCallback(async (): Promise<void> => {
        const worker = workerRef.current;
        if (!worker) {
            return;
        }

        let status;
        try {
            status = await worker.status();
        } catch {
            return;
        }
        if (!mountedRef.current) {
            return;
        }

        dispatch({ type: "status", status });

        let handshake: ReturnType<typeof parseHandshake> | null = null;
        if (status.handshake) {
            try {
                handshake = parseHandshake(status.handshake);
            } catch {
                handshake = null;
            }
        }

        const workingDirectory = activeWorkingDirectoryRef.current;
        if (workingDirectory) {
            try {
                const read = await host.readHandshake(workingDirectory);
                if (read.handshake) {
                    handshake = read.handshake;
                    dispatch({ type: "handshake", handshake: read.handshake, error: null });
                } else if (read.error && !handshake) {
                    // The worker also returns the handshake; a host filesystem restriction
                    // must not hide a setup that is otherwise running.
                    dispatch({ type: "handshake", handshake: null, error: read.error });
                }
            } catch {
                // Access can disappear when the tool window is closing.
            }
        } else if (handshake) {
            dispatch({ type: "handshake", handshake, error: null });
        }

        if (operationRef.current === "signin") {
            if (status.running) {
                return;
            }

            stopPolling();
            await releaseGuard();
            const result = status.launcherResult;
            const message = result?.error ?? status.lastError ?? handshake?.error ?? null;
            try {
                await worker.dispose();
            } catch {
                // Best effort.
            }
            workerRef.current = null;
            if (result?.signedIn) {
                if (mountedRef.current) {
                    dispatch({ type: "signInFinished", account: result.account });
                }
                await loadRepositoriesInternal(stateRef.current.provider, validateTenantIdQuietly(stateRef.current.tenantId));
            } else if (mountedRef.current) {
                dispatch({ type: "error", message: message ?? "Sign-in did not complete. Try again." });
            }
            return;
        }

        if (handshake && handshake.browserAccess !== "Local" && !handshake.finished && !handshake.cancelled) {
            stopPolling();
            await releaseGuard();
            if (mountedRef.current) {
                dispatch({
                    type: "error",
                    message:
                        "This setup is running in a forwarded environment and cannot be embedded. Use the URL printed in the setup window.",
                });
            }
            return;
        }

        if (handshake && (handshake.finished || handshake.cancelled || handshake.error)) {
            await finish(handshake.result, handshake);
            return;
        }

        if (!status.running) {
            if (status.exitCode === 0) {
                // Older setup releases do not write a handshake. A clean exit is the only
                // success signal they provide, so show the checklist instead of an error.
                await finish(null, null);
                return;
            }
            stopPolling();
            await releaseGuard();
            if (mountedRef.current) {
                dispatch({
                    type: "error",
                    message:
                        status.lastError ||
                        handshake?.error ||
                        `Setup stopped before it finished (exit code ${status.exitCode ?? "unknown"}). Check the setup log for details.`,
                });
            }
        }
    }, [finish, host, loadRepositoriesInternal, releaseGuard, stopPolling]);

    const startPolling = useCallback((): void => {
        if (pollRef.current !== null) {
            return;
        }
        pollRef.current = window.setInterval(() => {
            void poll();
        }, POLL_INTERVAL_MS);
        void poll();
    }, [poll]);

    const start = useCallback(
        async (targetOverride?: SavedTarget): Promise<void> => {
            if (!host.isAvailable) {
                dispatch({ type: "error", message: "Open this tool inside Power Platform ToolBox Desktop." });
                return;
            }
            if (!host.isDesktop) {
                dispatch({ type: "error", message: "This tool requires Power Platform ToolBox Desktop." });
                return;
            }
            if (isMacOs()) {
                dispatch({ type: "error", message: "This tool supports Windows and Linux. macOS is not supported." });
                return;
            }

            await ensureSettingsLoaded();
            const current = stateRef.current;
            const provider = targetOverride?.provider ?? current.provider;
            const targetKind = targetOverride?.kind ?? current.targetKind;
            const workingDirectory =
                targetKind === "folder" ? (targetOverride?.workingDirectory ?? current.workingDirectory) : "";
            const repository = targetKind === "repository" ? (targetOverride?.repository ?? current.selectedRepository) : null;
            const setupScriptPath = await localScriptFor(provider);

            let request: SetupStartRequest;
            try {
                const draft: SetupDraft = {
                    provider,
                    targetKind,
                    workingDirectory,
                    repository,
                    tenantId: current.tenantId,
                    ref: current.ref,
                    port: current.port,
                    pathEntries: toolPathEntriesRef.current,
                };
                if (setupScriptPath) {
                    draft.setupScriptPath = setupScriptPath;
                }
                request = buildSetupRequest(draft);
            } catch (error) {
                dispatch({ type: "error", message: error instanceof Error ? error.message : "The setup options are invalid." });
                return;
            }

            operationRef.current = "setup";
            activeWorkingDirectoryRef.current = request.workingDirectory;
            dispatch({ type: "startRequest", operation: "setup" });

            try {
                await host.guardClose();
                guardRef.current = true;
            } catch {
                // Best effort; the host will still stop the worker if the tool closes.
            }

            try {
                const worker = await createSetupWorker(host, (progress) => {
                    if (mountedRef.current) {
                        dispatch({ type: "progress", stage: progress.stage, message: progress.message });
                    }
                });
                workerRef.current = worker;

                const release = setupScriptPath
                    ? {
                          version: "local",
                          tag: "local",
                          provider,
                          assetName: fileNameOf(setupScriptPath),
                          assetUrl: "",
                          sha256: "local-source",
                          publishedAt: null,
                      }
                    : await worker.resolveRelease(provider);
                if (mountedRef.current) {
                    dispatch({ type: "release", release });
                }

                const setup: SetupStartResult = await worker.start(request);
                const target = parseWizardUrl(setup.url);
                activeWorkingDirectoryRef.current = setup.workingDirectory;
                if (!mountedRef.current) {
                    return;
                }
                dispatch({ type: "started", setup, target });
                startPolling();

                try {
                    if (targetKind === "folder") {
                        await saveUsedTarget(folderTarget(provider, setup.workingDirectory));
                        await host.setSetting("lastPlan", {
                            ...planFromState(current),
                            provider,
                            workingDirectory: setup.workingDirectory,
                        });
                    } else if (repository) {
                        await saveUsedTarget(repositoryTarget(provider, repository));
                    }
                } catch {
                    // Persistence is a convenience; setup is already running.
                }
            } catch (error) {
                await releaseGuard();
                if (mountedRef.current) {
                    dispatch({ type: "error", message: describeWorkerError(error) });
                }
            }
        },
        [ensureSettingsLoaded, host, localScriptFor, releaseGuard, saveUsedTarget, startPolling],
    );

    const signIn = useCallback(async (): Promise<void> => {
        if (!host.isAvailable || !host.isDesktop) {
            dispatch({ type: "error", message: "This tool requires Power Platform ToolBox Desktop." });
            return;
        }
        await ensureSettingsLoaded();
        const current = stateRef.current;
        const provider = current.provider;
        const setupScriptPath = await localScriptFor(provider);
        let tenantId = "";
        try {
            tenantId = validateTenantId(current.tenantId);
        } catch (error) {
            dispatch({ type: "error", message: error instanceof Error ? error.message : "The tenant is invalid." });
            return;
        }

        const request: SetupStartRequest = {
            provider,
            workingDirectory: "",
            launcherMode: "signin",
        };
        if (toolPathEntriesRef.current.length) {
            request.pathEntries = toolPathEntriesRef.current;
        }
        if (tenantId) {
            request.tenantId = tenantId;
        }
        if (setupScriptPath) {
            request.setupScriptPath = setupScriptPath;
        }

        operationRef.current = "signin";
        activeWorkingDirectoryRef.current = "";
        dispatch({ type: "startRequest", operation: "signin" });

        try {
            await host.guardClose();
            guardRef.current = true;
        } catch {
            // Best effort.
        }

        try {
            const worker = await createSetupWorker(host, (progress) => {
                if (mountedRef.current) {
                    dispatch({ type: "progress", stage: progress.stage, message: progress.message });
                }
            });
            workerRef.current = worker;

            const release = setupScriptPath
                ? {
                      version: "local",
                      tag: "local",
                      provider,
                      assetName: fileNameOf(setupScriptPath),
                      assetUrl: "",
                      sha256: "local-source",
                      publishedAt: null,
                  }
                : await worker.resolveRelease(provider);
            if (mountedRef.current) {
                dispatch({ type: "release", release });
            }

            const setup = await worker.start(request);
            const target = parseWizardUrl(setup.url);
            activeWorkingDirectoryRef.current = setup.workingDirectory;
            if (!mountedRef.current) {
                return;
            }
            dispatch({ type: "started", setup, target });
            startPolling();
        } catch (error) {
            await releaseGuard();
            if (mountedRef.current) {
                dispatch({ type: "error", message: describeWorkerError(error) });
            }
        }
    }, [ensureSettingsLoaded, host, localScriptFor, releaseGuard, startPolling]);

    const stop = useCallback(async (): Promise<void> => {
        dispatch({ type: "stopping" });
        stopPolling();
        const worker = workerRef.current;
        try {
            await worker?.stop();
            await worker?.dispose();
        } catch (error) {
            if (mountedRef.current) {
                dispatch({
                    type: "error",
                    message: `Setup could not be stopped: ${describeWorkerError(error)} Check the setup log and retry.`,
                });
            }
            return;
        }
        workerRef.current = null;
        operationRef.current = "setup";
        await releaseGuard();
        if (mountedRef.current) {
            dispatch({ type: "reset" });
        }
    }, [releaseGuard, stopPolling]);

    const reset = useCallback(async (): Promise<void> => {
        stopPolling();
        try {
            await workerRef.current?.dispose();
        } catch {
            // Best effort.
        }
        workerRef.current = null;
        operationRef.current = "setup";
        await releaseGuard();
        if (mountedRef.current) {
            dispatch({ type: "reset" });
        }
    }, [releaseGuard, stopPolling]);

    const refreshHandshake = useCallback(async (): Promise<void> => {
        const workingDirectory = activeWorkingDirectoryRef.current;
        if (!workingDirectory) {
            return;
        }
        try {
            const read = await host.readHandshake(workingDirectory);
            if (mountedRef.current) {
                dispatch({ type: "handshake", handshake: read.handshake, error: read.error });
            }
        } catch (error) {
            if (mountedRef.current) {
                dispatch({
                    type: "handshake",
                    handshake: null,
                    error: error instanceof Error ? error.message : "The setup handshake could not be read.",
                });
            }
        }
    }, [host]);

    const chooseFolder = useCallback(async (): Promise<void> => {
        try {
            const folder = await host.chooseFolder(stateRef.current.workingDirectory || undefined);
            if (folder && mountedRef.current) {
                dispatch({ type: "workingDirectory", workingDirectory: folder });
            }
        } catch (error) {
            dispatch({ type: "error", message: error instanceof Error ? error.message : "The folder could not be selected." });
        }
    }, [host]);

    const toggleFavorite = useCallback(
        async (id: string): Promise<void> => {
            await persistTargets(toggleSavedTargetFavorite(stateRef.current.savedTargets, id));
        },
        [persistTargets],
    );

    const removeTarget = useCallback(
        async (id: string): Promise<void> => {
            await persistTargets(removeSavedTargetFromList(stateRef.current.savedTargets, id));
        },
        [persistTargets],
    );

    const launchTarget = useCallback(
        async (target: SavedTarget): Promise<void> => {
            dispatch({ type: "provider", provider: target.provider });
            dispatch({ type: "targetKind", targetKind: target.kind });
            if (target.kind === "repository" && target.repository) {
                dispatch({ type: "repositorySelection", repository: target.repository });
            }
            if (target.workingDirectory) {
                dispatch({ type: "workingDirectory", workingDirectory: target.workingDirectory });
            }
            await start(target);
        },
        [start],
    );

    const copyText = useCallback(
        async (text: string): Promise<void> => {
            try {
                await host.copyText(text);
            } catch (error) {
                await host.notify({
                    title: "Copy failed",
                    body: error instanceof Error ? error.message : "The text could not be copied.",
                    type: "error",
                });
            }
        },
        [host],
    );

    const openExternal = useCallback(
        async (url: string): Promise<void> => {
            try {
                await host.openExternal(url);
            } catch (error) {
                await host.notify({
                    title: "Could not open link",
                    body: error instanceof Error ? error.message : "The link could not be opened.",
                    type: "error",
                });
            }
        },
        [host],
    );

    const completeFromWizard = useCallback(
        async (result: SetupResult): Promise<void> => {
            await finish(result, stateRef.current.handshake);
        },
        [finish],
    );

    return {
        state,
        host,
        setTheme,
        setProvider: (provider) => dispatch({ type: "provider", provider }),
        setTargetKind: (targetKind) => dispatch({ type: "targetKind", targetKind }),
        setRepository: (repository) => dispatch({ type: "repositorySelection", repository }),
        chooseFolder,
        setTenantId: (tenantId) => dispatch({ type: "tenantId", tenantId }),
        setRef: (ref) => dispatch({ type: "ref", ref }),
        setPort: (port) => dispatch({ type: "port", port }),
        setToolPathEntries,
        loadRepositories,
        signIn,
        start,
        launchTarget,
        toggleFavorite,
        removeTarget,
        stop,
        reset,
        refreshHandshake,
        copyText,
        openExternal,
        completeFromWizard,
    };
}

function validateTenantIdQuietly(value: string): string {
    try {
        return validateTenantId(value);
    } catch {
        return "";
    }
}
