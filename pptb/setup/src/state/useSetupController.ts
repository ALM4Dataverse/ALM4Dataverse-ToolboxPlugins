import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { parseHandshake } from "../api/handshake";
import { fileNameOf } from "../api/paths";
import { isMacOs } from "../api/platform";
import { createHost } from "../api/pptb";
import type { Host } from "../api/pptb";
import { parseWizardUrl } from "../api/wizardUrl";
import { createSetupWorker, describeWorkerError } from "../api/worker";
import type { SetupWorker } from "../api/worker";
import { validatePort, validateRef, validateTenantId } from "../commands/setupCommand";
import type { Handshake, Provider, SetupResult, SetupStartRequest, Theme } from "../types";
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
    chooseFolder(): Promise<void>;
    setTenantId(value: string): void;
    setRef(value: string): void;
    setPort(value: number | null): void;
    start(): Promise<void>;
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

    const mountedRef = useRef(true);
    const workerRef = useRef<SetupWorker | null>(null);
    const pollRef = useRef<number | null>(null);
    const guardRef = useRef(false);
    const workingDirectoryRef = useRef(state.workingDirectory);

    useEffect(() => {
        workingDirectoryRef.current = state.workingDirectory;
    }, [state.workingDirectory]);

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

        let handshake: Handshake | null = null;
        if (status.handshake) {
            try {
                handshake = parseHandshake(status.handshake);
            } catch {
                handshake = null;
            }
        }

        const workingDirectory = workingDirectoryRef.current;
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
    }, [finish, host, releaseGuard, stopPolling]);

    const startPolling = useCallback((): void => {
        if (pollRef.current !== null) {
            return;
        }
        pollRef.current = window.setInterval(() => {
            void poll();
        }, POLL_INTERVAL_MS);
        void poll();
    }, [poll]);

    const start = useCallback(async (): Promise<void> => {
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
        if (!state.workingDirectory.trim()) {
            dispatch({ type: "error", message: "Choose the folder where setup should run." });
            return;
        }

        let tenantId = "";
        let ref = "";
        let port: number | undefined;
        try {
            tenantId = validateTenantId(state.tenantId);
            ref = validateRef(state.ref);
            port = validatePort(state.port);
        } catch (error) {
            dispatch({ type: "error", message: error instanceof Error ? error.message : "The setup options are invalid." });
            return;
        }

        workingDirectoryRef.current = state.workingDirectory;
        const localSetupScripts = await host.getSetting<Partial<Record<Provider, string>>>("localSetupScripts");
        const localSetupScript =
            localSetupScripts?.[state.provider] ?? (await host.getSetting<string>("localSetupScriptPath"));
        dispatch({ type: "startRequest" });

        try {
            await host.guardClose();
            guardRef.current = true;
        } catch {
            // Best effort; the host will still stop the worker if the tool closes.
        }

        const request: SetupStartRequest = {
            provider: state.provider,
            workingDirectory: state.workingDirectory,
        };
        if (tenantId) {
            request.tenantId = tenantId;
        }
        if (ref) {
            request.ref = ref;
        }
        if (port !== undefined) {
            request.port = port;
        }
        if (localSetupScript) {
            request.setupScriptPath = localSetupScript;
        }

        try {
            const worker = await createSetupWorker(host, (progress) => {
                if (mountedRef.current) {
                    dispatch({ type: "progress", stage: progress.stage, message: progress.message });
                }
            });
            workerRef.current = worker;

            const release = localSetupScript
                ? {
                      version: "local",
                      tag: "local",
                      provider: state.provider,
                      assetName: fileNameOf(localSetupScript),
                      assetUrl: "",
                      sha256: "local-source",
                      publishedAt: null,
                  }
                : await worker.resolveRelease(state.provider);
            if (mountedRef.current) {
                dispatch({ type: "release", release });
            }

            const setup = await worker.start(request);
            const target = parseWizardUrl(setup.url);
            if (!mountedRef.current) {
                return;
            }
            dispatch({ type: "started", setup, target });
            await host.setSetting("lastPlan", planFromState(state));
            startPolling();
        } catch (error) {
            await releaseGuard();
            if (mountedRef.current) {
                dispatch({ type: "error", message: describeWorkerError(error) });
            }
        }
    }, [host, releaseGuard, startPolling, state]);

    const stop = useCallback(async (): Promise<void> => {
        dispatch({ type: "stopping" });
        stopPolling();
        try {
            await workerRef.current?.stop();
        } catch {
            // The host may already have stopped the worker.
        }
        try {
            await workerRef.current?.dispose();
        } catch {
            // Best effort.
        }
        workerRef.current = null;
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
        await releaseGuard();
        if (mountedRef.current) {
            dispatch({ type: "reset" });
        }
    }, [releaseGuard, stopPolling]);

    const refreshHandshake = useCallback(async (): Promise<void> => {
        if (!state.workingDirectory) {
            return;
        }
        try {
            const read = await host.readHandshake(state.workingDirectory);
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
    }, [host, state.workingDirectory]);

    const chooseFolder = useCallback(async (): Promise<void> => {
        try {
            const folder = await host.chooseFolder(state.workingDirectory || undefined);
            if (folder && mountedRef.current) {
                dispatch({ type: "workingDirectory", workingDirectory: folder });
            }
        } catch (error) {
            dispatch({ type: "error", message: error instanceof Error ? error.message : "The folder could not be selected." });
        }
    }, [host, state.workingDirectory]);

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
            await finish(result, state.handshake);
        },
        [finish, state.handshake],
    );

    return {
        state,
        host,
        setTheme,
        setProvider: (provider) => dispatch({ type: "provider", provider }),
        chooseFolder,
        setTenantId: (tenantId) => dispatch({ type: "tenantId", tenantId }),
        setRef: (ref) => dispatch({ type: "ref", ref }),
        setPort: (port) => dispatch({ type: "port", port }),
        start,
        stop,
        reset,
        refreshHandshake,
        copyText,
        openExternal,
        completeFromWizard,
    };
}
