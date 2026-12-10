import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import packageJson from "../../package.json";
import { parseHandshake } from "../api/handshake";
import { fileNameOf } from "../api/paths";
import { isMacOs } from "../api/platform";
import { createHost } from "../api/pptb";
import type { Host } from "../api/pptb";
import { parseWizardUrl } from "../api/wizardUrl";
import { createSetupWorker, describeWorkerError } from "../api/worker";
import type { SetupProgress, SetupWorker } from "../api/worker";
import { buildSetupRequest } from "../commands/setupRequest";
import type { SetupDraft } from "../commands/setupRequest";
import { validateRef, validateSharedRepository, validateTenantId } from "../commands/setupCommand";
import type { Handshake, LauncherOperationResult, LaunchAction, Provider, ReleaseOption, RepositorySummary, SavedTarget, SetupPrerequisiteCheck, SetupResult, SetupStartRequest, SetupStartResult, SetupStatus, TargetKind, Theme } from "../types";
import {
    folderTarget,
    isSavedTargetArray,
    removeSavedTarget as removeSavedTargetFromList,
    repositoryTarget,
    repositorySummaryFromWizard,
    toggleSavedTargetFavorite,
    upsertSavedTarget,
} from "./targets";
import {
    initialState,
    isLastPlan,
    planFromState,
    STANDARD_SHARED_REPOSITORY,
    setupReducer,
} from "./setupReducer";
import type { LastPlan, SetupState } from "./setupReducer";

export interface SetupController {
    state: SetupState;
    host: Host;
    workerAuthorizationChecked: boolean;
    workerAuthorized: boolean;
    startupComplete: boolean;
    startupMessage: string;
    workerAuthorizationPending: boolean;
    workerAuthorizationError: string | null;
    workerAuthorizationWarning: string | null;
    authorizeWorker(): Promise<boolean>;
    setTheme(theme: Theme): void;
    setProvider(provider: Provider): void;
    setTargetKind(kind: TargetKind): void;
    setRepository(repository: RepositorySummary | null): void;
    chooseFolder(): Promise<void>;
    setTenantId(value: string): void;
    setRef(value: string): void;
    setPort(value: number | null): void;
    setSharedRepository(repository: string): void;
    setSharedSourceProvider(provider: Provider): void;
    setSharedRepositoryRef(ref: string): void;
    setShowPrereleases(show: boolean): void;
    loadSharedVersions(onProgress?: (progress: SetupProgress) => void): Promise<void>;
    loadPrerequisites(onProgress?: (progress: SetupProgress) => void): Promise<void>;
    loadRepositories(onProgress?: (progress: SetupProgress) => void): Promise<void>;
    signIn(switchAccount?: boolean): Promise<void>;
    start(target?: SavedTarget, action?: LaunchAction): Promise<void>;
    launchTarget(target: SavedTarget, action?: LaunchAction): Promise<void>;
    toggleFavorite(id: string): Promise<void>;
    removeTarget(id: string): Promise<void>;
    stop(): Promise<void>;
    reset(): Promise<void>;
    refreshHandshake(): Promise<void>;
    rememberNewRepository(repository: string): Promise<void>;
    copyText(text: string): Promise<void>;
    openExternal(url: string): Promise<void>;
    completeFromWizard(result: SetupResult): Promise<void>;
}

const POLL_INTERVAL_MS = 2000;
const WORKER_CONSENT_SETTING_KEY = "workerConsentAcknowledgedVersion";
const WORKER_CONSENT_VERSION = packageJson.version;

function handshakeFromStatus(status: SetupStatus): Handshake | null {
    if (!status.handshake) {
        return null;
    }
    try {
        return parseHandshake(status.handshake);
    } catch {
        return null;
    }
}

export function useSetupController(hostOverride?: Host): SetupController {
    const defaultHost = useMemo(() => createHost(), []);
    const host = hostOverride ?? defaultHost;
    const hostName = host.hostName ?? "Power Platform ToolBox";
    const [state, dispatch] = useReducer(setupReducer, initialState);
    const [workerAuthorizationChecked, setWorkerAuthorizationChecked] = useState(false);
    const [workerAuthorized, setWorkerAuthorized] = useState(false);
    const [startupComplete, setStartupComplete] = useState(false);
    const [startupMessage, setStartupMessage] = useState("Preparing the setup worker…");
    const [workerAuthorizationPending, setWorkerAuthorizationPending] = useState(false);
    const [workerAuthorizationError, setWorkerAuthorizationError] = useState<string | null>(null);
    const [workerAuthorizationWarning, setWorkerAuthorizationWarning] = useState<string | null>(null);

    const stateRef = useRef(state);
    stateRef.current = state;
    const operationRef = useRef<LaunchAction | "signin">("setup");
    const signInProviderRef = useRef<Provider | null>(null);
    const mountedRef = useRef(true);
    const workerRef = useRef<SetupWorker | null>(null);
    const pollRef = useRef<number | null>(null);
    const guardRef = useRef(false);
    const activeWorkingDirectoryRef = useRef("");
    const repositoryLoadKeyRef = useRef<string | null>(null);
    const repositoryRequestRef = useRef(0);
    const repositoryWorkerRef = useRef<SetupWorker | null>(null);
    const setupStartPendingRef = useRef(false);
    const sharedReleaseRequestRef = useRef(0);
    const prerequisiteRequestRef = useRef(0);
    const sourceConfigurationRequestRef = useRef(0);
    const workerAuthorizedRef = useRef(false);
    const workerAuthorizationAttemptRef = useRef<Promise<boolean> | null>(null);
    const startupPromiseRef = useRef<Promise<void> | null>(null);
    const workerAuthorizationReadyRef = useRef<{ promise: Promise<void>; resolve: () => void } | null>(null);
    if (!workerAuthorizationReadyRef.current) {
        let resolve!: () => void;
        const promise = new Promise<void>((complete) => {
            resolve = complete;
        });
        workerAuthorizationReadyRef.current = { promise, resolve };
    }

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

    useEffect(() => {
        let cancelled = false;
        void host
            .getSetting<string>(WORKER_CONSENT_SETTING_KEY)
            .then((consentedVersion) => {
                if (cancelled || !mountedRef.current) {
                    return;
                }
                const isAuthorized = consentedVersion === WORKER_CONSENT_VERSION;
                workerAuthorizedRef.current = isAuthorized;
                setWorkerAuthorized(isAuthorized);
                setWorkerAuthorizationChecked(true);
            })
            .catch((error: unknown) => {
                if (cancelled || !mountedRef.current) {
                    return;
                }
                setWorkerAuthorizationWarning(
                    `The previous worker permission could not be checked: ${describeWorkerError(error)} You can continue and ${hostName} will ask again if needed.`,
                );
                setWorkerAuthorizationChecked(true);
            })
            .finally(() => {
                workerAuthorizationReadyRef.current?.resolve();
            });
        return () => {
            cancelled = true;
        };
    }, [host]);

    const authorizeWorker = useCallback(async (): Promise<boolean> => {
        await workerAuthorizationReadyRef.current?.promise;
        if (workerAuthorizedRef.current) {
            return true;
        }
        if (workerAuthorizationAttemptRef.current) {
            return workerAuthorizationAttemptRef.current;
        }

        setWorkerAuthorizationPending(true);
        setWorkerAuthorizationError(null);
        const attempt = (async (): Promise<boolean> => {
            let worker: SetupWorker | null = null;
            try {
                worker = await createSetupWorker(host, (progress) => {
                    if (mountedRef.current) {
                        setStartupMessage(progress.message);
                    }
                });
                const connectedWorker = worker;
                worker = null;
                await connectedWorker.dispose();

                workerAuthorizedRef.current = true;
                if (mountedRef.current) {
                    setWorkerAuthorized(true);
                    setWorkerAuthorizationError(null);
                }
                try {
                    await host.setSetting(WORKER_CONSENT_SETTING_KEY, WORKER_CONSENT_VERSION);
                    if (mountedRef.current) {
                        setWorkerAuthorizationWarning(null);
                    }
                } catch (error) {
                    if (mountedRef.current) {
                        setWorkerAuthorizationWarning(
                            `Worker permission was granted, but ${hostName} could not remember it for version ${WORKER_CONSENT_VERSION}: ${describeWorkerError(error)} The welcome screen may appear again next time.`,
                        );
                    }
                }
                return true;
            } catch (error) {
                if (mountedRef.current) {
                    setWorkerAuthorizationError(describeWorkerError(error));
                }
                const rawMessage = (error instanceof Error ? error.message : String(error)).toLowerCase();
                if (rawMessage.includes("consent") || rawMessage.includes("denied")) {
                    try {
                        await host.setSetting(WORKER_CONSENT_SETTING_KEY, "");
                    } catch (settingError) {
                        if (mountedRef.current) {
                            setWorkerAuthorizationWarning(
                                `${hostName} could not clear the saved worker permission after consent was declined: ${describeWorkerError(settingError)}`,
                            );
                        }
                    }
                }
                return false;
            } finally {
                if (worker) {
                    const unclosedWorker = worker;
                    worker = null;
                    try {
                        await unclosedWorker.dispose();
                    } catch (error) {
                        if (mountedRef.current) {
                            setWorkerAuthorizationWarning(
                                `The setup worker could not be closed after the permission check: ${describeWorkerError(error)}`,
                            );
                        }
                    }
                }
                if (mountedRef.current) {
                    setWorkerAuthorizationPending(false);
                }
            }
        })();
        workerAuthorizationAttemptRef.current = attempt;
        const authorized = await attempt;
        if (workerAuthorizationAttemptRef.current === attempt) {
            workerAuthorizationAttemptRef.current = null;
        }
        return authorized;
    }, [host]);

    const handleWorkerError = useCallback(
        async (error: unknown): Promise<string> => {
            const message = describeWorkerError(error);
            const rawMessage = (error instanceof Error ? error.message : String(error)).toLowerCase();
            if (rawMessage.includes("consent") || rawMessage.includes("denied")) {
                workerAuthorizedRef.current = false;
                if (mountedRef.current) {
                    setWorkerAuthorized(false);
                    setWorkerAuthorizationError(message);
                }
                try {
                    await host.setSetting(WORKER_CONSENT_SETTING_KEY, "");
                } catch (settingError) {
                    if (mountedRef.current) {
                        setWorkerAuthorizationWarning(
                            `${hostName} could not clear the saved worker permission after consent was declined: ${describeWorkerError(settingError)}`,
                        );
                    }
                }
            }
            return message;
        },
        [host],
    );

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

    const localScriptFor = useCallback(
        async (provider: Provider): Promise<string | undefined> => {
            const localSetupScripts = await host.getSetting<Partial<Record<Provider, string>>>("localSetupScripts");
            return localSetupScripts?.[provider] ?? (await host.getSetting<string>("localSetupScriptPath"));
        },
        [host],
    );

    const loadPrerequisitesFor = useCallback(
        async (provider: Provider, onProgress?: (progress: SetupProgress) => void): Promise<void> => {
            if (!workerAuthorizedRef.current) {
                return;
            }
            const requestId = ++prerequisiteRequestRef.current;
            dispatch({ type: "prerequisiteCheckStart" });
            let worker: SetupWorker | null = null;
            try {
                const setupScriptPath = await localScriptFor(provider);
                worker = await createSetupWorker(host, onProgress ?? (() => undefined));
                const result: SetupPrerequisiteCheck = await worker.checkPrerequisites(
                    provider,
                    undefined,
                    setupScriptPath,
                );
                if (mountedRef.current && prerequisiteRequestRef.current === requestId) {
                    dispatch({ type: "prerequisiteCheck", result });
                }
            } catch (error) {
                const message = await handleWorkerError(error);
                if (mountedRef.current && prerequisiteRequestRef.current === requestId) {
                    dispatch({
                        type: "prerequisiteCheckError",
                        message,
                    });
                }
            } finally {
                try {
                    await worker?.dispose();
                } catch {
                    // Best effort.
                }
            }
        },
        [handleWorkerError, host, localScriptFor],
    );

    const loadPrerequisites = useCallback(async (onProgress?: (progress: SetupProgress) => void): Promise<void> => {
        await loadPrerequisitesFor(stateRef.current.provider, onProgress);
    }, [loadPrerequisitesFor]);

    const automaticPrerequisiteProviderRef = useRef<Provider | null>(null);
    useEffect(() => {
        if (!host.isAvailable || !host.isDesktop || !workerAuthorized || !startupComplete) {
            return;
        }
        if (automaticPrerequisiteProviderRef.current === state.provider) {
            return;
        }
        automaticPrerequisiteProviderRef.current = state.provider;
        void loadPrerequisites();
    }, [host.isAvailable, host.isDesktop, loadPrerequisites, state.provider, startupComplete, workerAuthorized]);

    const sharedVersionLoadKey = (current: SetupState): string =>
        JSON.stringify([
            current.provider,
            current.sharedRepository,
            current.sharedSourceProvider,
            current.tenantId,
            current.targetKind,
            current.selectedRepository?.organization,
            current.selectedRepository?.project,
            current.sourceConfiguration?.targetOrganization,
            current.sourceConfiguration?.targetProject,
        ]);

    const loadSharedVersions = useCallback(async (onProgress?: (progress: SetupProgress) => void): Promise<void> => {
        if (!workerAuthorizedRef.current) {
            return;
        }
        const current = stateRef.current;
        const { provider: targetProvider, sharedRepository, sharedSourceProvider } = current;
        const requestId = ++sharedReleaseRequestRef.current;
        const repositoryPattern =
            sharedSourceProvider === "github"
                ? /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
                : /^[^/\\\x00-\x1f]{1,200}$/;
        if (!repositoryPattern.test(sharedRepository.trim())) {
            dispatch({ type: "sourceReleases", releases: [] });
            return;
        }
        const organization =
            current.targetKind === "folder"
                ? current.sourceConfiguration?.targetOrganization
                : current.selectedRepository?.organization;
        const project =
            current.targetKind === "folder"
                ? current.sourceConfiguration?.targetProject
                : current.selectedRepository?.project;
        if (sharedSourceProvider === "azdo" && (!organization || !project)) {
            dispatch({ type: "sourceReleases", releases: [] });
            return;
        }
        dispatch({ type: "sourceReleasesStart" });
        let worker: SetupWorker | null = null;
        try {
            worker = await createSetupWorker(host, onProgress ?? (() => undefined));
            const setupScriptPath = await localScriptFor(targetProvider);
            const releases: ReleaseOption[] = await worker.listSharedVersions(
                sharedSourceProvider,
                sharedRepository.trim(),
                organization ?? undefined,
                project ?? undefined,
                validateTenantIdQuietly(current.tenantId) || undefined,
                setupScriptPath,
            );
            if (releases.length === 0) {
                throw new Error(`No versions were found for the shared repository '${sharedRepository.trim()}'.`);
            }
            if (mountedRef.current && sharedReleaseRequestRef.current === requestId) {
                dispatch({ type: "sourceReleases", releases });
            }
        } catch (error) {
            const message = await handleWorkerError(error);
            if (mountedRef.current && sharedReleaseRequestRef.current === requestId) {
                dispatch({ type: "sourceReleasesError", message });
            }
        } finally {
            try {
                await worker?.dispose();
            } catch {
                // Best effort.
            }
        }
    }, [handleWorkerError, host, localScriptFor]);

    const automaticSharedVersionKeyRef = useRef<string | null>(null);
    useEffect(() => {
        if (!workerAuthorized || !startupComplete) {
            return;
        }
        const key = sharedVersionLoadKey(state);
        if (automaticSharedVersionKeyRef.current === key) {
            return;
        }
        automaticSharedVersionKeyRef.current = key;
        void loadSharedVersions();
    }, [
        loadSharedVersions,
        startupComplete,
        state.provider,
        state.sharedRepository,
        state.sharedSourceProvider,
        state.tenantId,
        state.targetKind,
        state.selectedRepository?.organization,
        state.selectedRepository?.project,
        state.sourceConfiguration?.targetOrganization,
        state.sourceConfiguration?.targetProject,
        workerAuthorized,
    ]);

    const inspectSharedSource = useCallback(
        async (workingDirectory: string): Promise<void> => {
            if (!workerAuthorizedRef.current) {
                return;
            }
            const requestId = ++sourceConfigurationRequestRef.current;
            let worker: SetupWorker | null = null;
            try {
                worker = await createSetupWorker(host, () => undefined);
                const configuration = await worker.readSharedSourceConfiguration(workingDirectory);
                if (mountedRef.current && sourceConfigurationRequestRef.current === requestId) {
                    dispatch({
                        type: "sourceConfiguration",
                        directory: workingDirectory,
                        configuration,
                        error: null,
                    });
                }
            } catch (error) {
                const message = await handleWorkerError(error);
                if (mountedRef.current && sourceConfigurationRequestRef.current === requestId) {
                    dispatch({
                        type: "sourceConfiguration",
                        directory: workingDirectory,
                        configuration: null,
                        error: message,
                    });
                }
            } finally {
                try {
                    await worker?.dispose();
                } catch {
                    // Best effort.
                }
            }
        },
        [handleWorkerError, host],
    );

    useEffect(() => {
        if (workerAuthorized && state.targetKind === "folder" && state.workingDirectory) {
            void inspectSharedSource(state.workingDirectory);
        }
    }, [inspectSharedSource, state.targetKind, state.workingDirectory, workerAuthorized]);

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

    const saveUsedTarget = useCallback(
        async (target: SavedTarget): Promise<void> => {
            const current = stateRef.current.savedTargets;
            await persistTargets(upsertSavedTarget(current, { ...target, lastUsedAt: new Date().toISOString() }));
        },
        [persistTargets],
    );

    const rememberNewRepository = useCallback(
        async (name: string): Promise<void> => {
            const current = stateRef.current;
            if (current.targetKind !== "newRepository") {
                return;
            }
            const repository = repositorySummaryFromWizard(current.provider, name);
            if (!repository) {
                return;
            }
            const target = repositoryTarget(current.provider, repository);
            if (current.savedTargets.some((savedTarget) => savedTarget.id === target.id)) {
                return;
            }
            await saveUsedTarget(target);
        },
        [saveUsedTarget],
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

    const cancelRepositoryLoad = useCallback(async (): Promise<void> => {
        repositoryRequestRef.current += 1;
        repositoryLoadKeyRef.current = null;
        const worker = repositoryWorkerRef.current;
        repositoryWorkerRef.current = null;
        await worker?.dispose();
    }, []);

    const loadRepositoriesInternal = useCallback(
        async (
            provider: Provider,
            tenantId: string,
            preferredUsername?: string,
            onProgress?: (progress: SetupProgress) => void,
        ): Promise<void> => {
            if (!workerAuthorizedRef.current || setupStartPendingRef.current) {
                return;
            }
            const loadKey = `${provider}:${tenantId}`;
            if (repositoryLoadKeyRef.current === loadKey) {
                return;
            }
            repositoryLoadKeyRef.current = loadKey;
            const requestId = ++repositoryRequestRef.current;
            dispatch({ type: "repositoryListStart" });
            let worker: SetupWorker | null = null;
            try {
                const setupScriptPath = await localScriptFor(provider);
                if (setupStartPendingRef.current || repositoryRequestRef.current !== requestId) {
                    return;
                }
                worker = await createSetupWorker(host, onProgress ?? (() => undefined));
                if (setupStartPendingRef.current || repositoryRequestRef.current !== requestId) {
                    await worker.dispose();
                    worker = null;
                    return;
                }
                repositoryWorkerRef.current = worker;
                const result: LauncherOperationResult = await worker.listRepositories(
                    provider,
                    tenantId || undefined,
                    setupScriptPath,
                    preferredUsername,
                );
                if (mountedRef.current && repositoryRequestRef.current === requestId) {
                    dispatch({ type: "repositoryList", result });
                }
            } catch (error) {
                const message = await handleWorkerError(error);
                if (mountedRef.current && repositoryRequestRef.current === requestId) {
                    dispatch({
                        type: "repositoryListError",
                        message,
                    });
                }
            } finally {
                if (repositoryLoadKeyRef.current === loadKey) {
                    repositoryLoadKeyRef.current = null;
                }
                if (repositoryWorkerRef.current === worker) {
                    repositoryWorkerRef.current = null;
                }
                try {
                    await worker?.dispose();
                } catch {
                    // Best effort.
                }
            }
        },
        [handleWorkerError, host, localScriptFor],
    );

    const loadRepositories = useCallback(async (onProgress?: (progress: SetupProgress) => void): Promise<void> => {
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
        const preferredUsername =
            current.repositoryList?.provider === current.provider ? current.repositoryList.account ?? undefined : undefined;
        await loadRepositoriesInternal(current.provider, tenantId, preferredUsername, onProgress);
    }, [loadRepositoriesInternal]);

    useEffect(() => {
        if (!workerAuthorizationChecked || !workerAuthorized) {
            setStartupComplete(false);
            startupPromiseRef.current = null;
            return;
        }

        let cancelled = false;
        if (!startupPromiseRef.current) {
            setStartupComplete(false);
            startupPromiseRef.current = (async () => {
                const onProgress = (progress: SetupProgress): void => {
                    if (mountedRef.current) {
                        setStartupMessage(progress.message);
                    }
                };
                setStartupMessage("Checking your sign-in and repositories…");
                await loadRepositories(onProgress);
                if (!mountedRef.current) {
                    return;
                }

                setStartupMessage("Checking setup requirements…");
                const provider = stateRef.current.provider;
                await loadPrerequisites(onProgress);
                automaticPrerequisiteProviderRef.current = provider;

                setStartupMessage("Loading shared setup versions…");
                const versionKey = sharedVersionLoadKey(stateRef.current);
                await loadSharedVersions(onProgress);
                automaticSharedVersionKeyRef.current = versionKey;
            })();
        }

        void startupPromiseRef.current.then(
            () => {
                if (!cancelled && mountedRef.current) {
                    setStartupComplete(true);
                }
            },
            (error: unknown) => {
                if (!cancelled && mountedRef.current) {
                    dispatch({ type: "error", message: describeWorkerError(error) });
                    setStartupComplete(true);
                }
            },
        );

        return () => {
            cancelled = true;
        };
    }, [loadPrerequisites, loadRepositories, loadSharedVersions, workerAuthorizationChecked, workerAuthorized]);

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

        let handshake = handshakeFromStatus(status);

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

        if (handshake?.applicationRepository) {
            await rememberNewRepository(handshake.applicationRepository);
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
                const signedInProvider = signInProviderRef.current ?? stateRef.current.provider;
                signInProviderRef.current = null;
                if (mountedRef.current) {
                    dispatch({ type: "signInFinished", account: result.account, provider: signedInProvider });
                }
                await loadRepositoriesInternal(
                    signedInProvider,
                    validateTenantIdQuietly(stateRef.current.tenantId),
                    result.account ?? undefined,
                );
            } else {
                signInProviderRef.current = null;
                if (mountedRef.current) {
                    dispatch({ type: "error", message: message ?? "Sign-in did not complete. Try again." });
                }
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
                        `This ${operationRef.current === "dashboard" ? "dashboard" : "setup"} is running in a forwarded environment and cannot be embedded. Use the URL printed in the setup window.`,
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
    }, [finish, host, loadRepositoriesInternal, rememberNewRepository, releaseGuard, stopPolling]);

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
        async (targetOverride?: SavedTarget, action: LaunchAction = "setup"): Promise<void> => {
            if (!host.isAvailable) {
                dispatch({ type: "error", message: `Open this tool inside ${hostName}.` });
                return;
            }
            if (!host.isDesktop) {
                dispatch({ type: "error", message: `This tool requires ${hostName}.` });
                return;
            }
            if (isMacOs()) {
                dispatch({ type: "error", message: "This tool supports Windows and Linux. macOS is not supported." });
                return;
            }
            if (!(await authorizeWorker())) {
                return;
            }

            const current = stateRef.current;
            const provider = targetOverride?.provider ?? current.provider;
            const targetKind = targetOverride?.kind ?? current.targetKind;
            const workingDirectory =
                targetKind === "folder" ? (targetOverride?.workingDirectory ?? current.workingDirectory) : "";
            const repository = targetKind === "repository" ? (targetOverride?.repository ?? current.selectedRepository) : null;
            const setupScriptPath = await localScriptFor(provider);
            const sharedRepository =
                provider === current.provider
                    ? current.sharedRepository
                    : STANDARD_SHARED_REPOSITORY;
            const sharedSourceProvider =
                provider === "azdo" && provider === current.provider ? current.sharedSourceProvider : "github";
            const sharedRepositoryRef =
                provider === current.provider ? current.sharedRepositoryRef : "stable";
            const checkedReleaseTag =
                current.prerequisiteCheck?.provider === provider
                    ? current.prerequisiteCheck.setupReleaseTag
                    : undefined;

            let request: SetupStartRequest;
            try {
                const draft: SetupDraft = {
                    provider,
                    sharedSourceProvider,
                    targetKind,
                    workingDirectory,
                    repository,
                    tenantId: current.tenantId,
                    ref: current.ref,
                    port: current.port,
                    sharedRepository,
                    sharedRepositoryRef,
                };
                if (setupScriptPath) {
                    draft.setupScriptPath = setupScriptPath;
                }
                request = buildSetupRequest(draft, action);
                const listedAccount = current.repositoryList?.provider === provider ? current.repositoryList.account : null;
                const selectedAccount =
                    current.signInAccountProvider === provider ? current.signInAccount : null;
                const preferredUsername = listedAccount || selectedAccount;
                if (provider === "azdo" && preferredUsername) {
                    request.preferredUsername = preferredUsername;
                }
                if (!setupScriptPath && checkedReleaseTag) {
                    request.releaseTag = checkedReleaseTag;
                }
            } catch (error) {
                dispatch({ type: "error", message: error instanceof Error ? error.message : "The setup options are invalid." });
                return;
            }

            operationRef.current = action;
            activeWorkingDirectoryRef.current = request.workingDirectory;
            dispatch({ type: "startRequest", operation: action });

            try {
                await host.guardClose();
                guardRef.current = true;
            } catch {
                // Best effort; the host will still stop the worker if the tool closes.
            }

            let worker: SetupWorker | null = null;
            try {
                await cancelRepositoryLoad();
                worker = await createSetupWorker(host, (progress) => {
                    if (mountedRef.current) {
                        dispatch({ type: "progress", stage: progress.stage, message: progress.message });
                    }
                });
                workerRef.current = worker;

                if (
                    targetKind === "folder" &&
                    workingDirectory &&
                    (current.sourceConfigurationDirectory !== workingDirectory ||
                        (!current.sourceConfiguration && !current.sourceConfigurationError))
                ) {
                    const configuration = await worker.readSharedSourceConfiguration(workingDirectory);
                    if (mountedRef.current) {
                        dispatch({
                            type: "sourceConfiguration",
                            directory: workingDirectory,
                            configuration,
                            error: null,
                        });
                    }
                    if (configuration.exists) {
                        const configuredProvider = configuration.provider?.toLowerCase();
                        const sourceProvider =
                            provider === "azdo" &&
                            (configuredProvider === "azdo" || configuredProvider === "azure devops")
                                ? "azdo"
                                : "github";
                        request.sharedRepository = validateSharedRepository(
                            sourceProvider,
                            configuration.repository ||
                                (sourceProvider === "github" ? STANDARD_SHARED_REPOSITORY : "ALM4Dataverse"),
                        );
                        request.sharedRepositoryProvider = sourceProvider;
                        request.sharedRepositoryRef = validateRef(configuration.ref ?? "") || "stable";
                    }
                }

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
                    : await worker.resolveRelease(provider, request.releaseTag);
                if (!setupScriptPath) {
                    request.releaseTag = release.tag;
                }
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
                            sharedRepository: request.sharedRepository,
                            sharedRepositoryRef: request.sharedRepositoryRef,
                            sharedSourceProvider: request.sharedRepositoryProvider ?? "github",
                        });
                    } else if (repository) {
                        await saveUsedTarget(repositoryTarget(provider, repository));
                    }
                } catch {
                    // Persistence is a convenience; setup is already running.
                }
            } catch (error) {
                await releaseGuard();
                let message = await handleWorkerError(error);
                if (worker) {
                    try {
                        const status = await worker.status();
                        if (mountedRef.current) {
                            dispatch({ type: "status", status });
                            const handshake = handshakeFromStatus(status);
                            if (handshake) {
                                dispatch({ type: "handshake", handshake, error: null });
                                if (handshake.applicationRepository) {
                                    await rememberNewRepository(handshake.applicationRepository);
                                }
                            }
                        }
                    } catch (statusError) {
                        message += `\n\nSetup output could not be collected: ${describeWorkerError(statusError)}`;
                    }
                    if (workerRef.current === worker) {
                        workerRef.current = null;
                    }
                    try {
                        await worker.dispose();
                    } catch (disposeError) {
                        message += `\n\nSetup worker cleanup failed: ${describeWorkerError(disposeError)}`;
                    }
                }
                if (mountedRef.current) {
                    dispatch({ type: "error", message });
                }
            }
        },
        [
            authorizeWorker,
            cancelRepositoryLoad,
            handleWorkerError,
            host,
            localScriptFor,
            rememberNewRepository,
            releaseGuard,
            saveUsedTarget,
            startPolling,
        ],
    );

    const signIn = useCallback(async (switchAccount = false): Promise<void> => {
        if (!host.isAvailable || !host.isDesktop) {
            dispatch({ type: "error", message: `This tool requires ${hostName}.` });
            return;
        }
        if (!(await authorizeWorker())) {
            return;
        }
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
        if (switchAccount) {
            request.switchAccount = true;
        }
        if (tenantId) {
            request.tenantId = tenantId;
        }
        if (setupScriptPath) {
            request.setupScriptPath = setupScriptPath;
        }

        signInProviderRef.current = provider;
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
            signInProviderRef.current = null;
            await releaseGuard();
            if (mountedRef.current) {
                dispatch({ type: "error", message: await handleWorkerError(error) });
            }
        }
    }, [authorizeWorker, handleWorkerError, host, localScriptFor, releaseGuard, startPolling]);

    const stop = useCallback(async (): Promise<void> => {
        dispatch({ type: "stopping" });
        stopPolling();
        signInProviderRef.current = null;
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
        signInProviderRef.current = null;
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
        async (target: SavedTarget, action: LaunchAction = "setup"): Promise<void> => {
            setupStartPendingRef.current = true;
            try {
                dispatch({ type: "provider", provider: target.provider });
                dispatch({ type: "targetKind", targetKind: target.kind });
                if (target.kind === "repository" && target.repository) {
                    dispatch({ type: "repositorySelection", repository: target.repository });
                }
                if (target.workingDirectory) {
                    dispatch({ type: "workingDirectory", workingDirectory: target.workingDirectory });
                }
                await start(target, action);
            } finally {
                setupStartPendingRef.current = false;
            }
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
        workerAuthorizationChecked,
        workerAuthorized,
        startupComplete,
        startupMessage,
        workerAuthorizationPending,
        workerAuthorizationError,
        workerAuthorizationWarning,
        authorizeWorker,
        setTheme,
        setProvider: (provider) => dispatch({ type: "provider", provider }),
        setTargetKind: (targetKind) => dispatch({ type: "targetKind", targetKind }),
        setRepository: (repository) => dispatch({ type: "repositorySelection", repository }),
        chooseFolder,
        setTenantId: (tenantId) => dispatch({ type: "tenantId", tenantId }),
        setRef: (ref) => dispatch({ type: "ref", ref }),
        setPort: (port) => dispatch({ type: "port", port }),
        setSharedRepository: (repository) => dispatch({ type: "sharedRepository", repository }),
        setSharedSourceProvider: (provider) => dispatch({ type: "sharedSourceProvider", provider }),
        setSharedRepositoryRef: (ref) => dispatch({ type: "sharedRepositoryRef", ref }),
        setShowPrereleases: (show) => dispatch({ type: "showPrereleases", show }),
        loadSharedVersions,
        loadPrerequisites,
        loadRepositories,
        signIn,
        start,
        launchTarget,
        toggleFavorite,
        removeTarget,
        stop,
        reset,
        refreshHandshake,
        rememberNewRepository,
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
