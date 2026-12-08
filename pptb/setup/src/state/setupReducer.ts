import type { WizardTarget } from "../api/wizardUrl";
import type { Handshake, LauncherOperationResult, LaunchAction, Phase, Provider, ReleaseInfo, ReleaseOption, RepositorySummary, SavedTarget, SetupPrerequisiteCheck, SetupResult, SetupStartResult, SetupStatus, TargetKind, Theme, SharedSourceConfiguration } from "../types";

export interface LastPlan {
    provider: Provider;
    workingDirectory: string;
    tenantId: string;
    ref: string;
    sharedRepository?: string;
    sharedRepositoryRef?: string;
    sharedSourceProvider?: Provider;
}

export interface SetupState {
    phase: Phase;
    theme: Theme;
    provider: Provider;
    targetKind: TargetKind;
    workingDirectory: string;
    selectedRepository: RepositorySummary | null;
    repositoryList: LauncherOperationResult | null;
    repositoryListLoading: boolean;
    repositoryListError: string | null;
    prerequisiteCheck: SetupPrerequisiteCheck | null;
    prerequisiteCheckLoading: boolean;
    prerequisiteCheckError: string | null;
    savedTargets: SavedTarget[];
    signInAccount: string | null;
    signInAccountProvider: Provider | null;
    operation: LaunchAction | "signin";
    tenantId: string;
    ref: string;
    port: number | null;
    release: ReleaseInfo | null;
    sharedRepository: string;
    sharedSourceProvider: Provider;
    sharedRepositoryRef: string;
    sourceConfiguration: SharedSourceConfiguration | null;
    sourceConfigurationDirectory: string;
    sourceConfigurationLoading: boolean;
    sourceConfigurationError: string | null;
    sourceReleases: ReleaseOption[];
    sourceReleasesLoading: boolean;
    sourceReleasesError: string | null;
    showPrereleases: boolean;
    progressStage: string;
    progressMessage: string;
    setup: SetupStartResult | null;
    wizardTarget: WizardTarget | null;
    handshake: Handshake | null;
    handshakeError: string | null;
    status: SetupStatus | null;
    result: SetupResult | null;
    error: string | null;
    isStarting: boolean;
    isStopping: boolean;
}

export type SetupAction =
    | { type: "theme"; theme: Theme }
    | { type: "provider"; provider: Provider }
    | { type: "targetKind"; targetKind: TargetKind }
    | { type: "workingDirectory"; workingDirectory: string }
    | { type: "repositorySelection"; repository: RepositorySummary | null }
    | { type: "repositoryListStart" }
    | { type: "repositoryList"; result: LauncherOperationResult }
    | { type: "repositoryListError"; message: string }
    | { type: "prerequisiteCheckStart" }
    | { type: "prerequisiteCheck"; result: SetupPrerequisiteCheck }
    | { type: "prerequisiteCheckError"; message: string }
    | { type: "savedTargets"; targets: SavedTarget[] }
    | { type: "signInFinished"; account: string | null; provider: Provider }
    | { type: "tenantId"; tenantId: string }
    | { type: "ref"; ref: string }
    | { type: "port"; port: number | null }
    | { type: "sharedRepository"; repository: string }
    | { type: "sharedSourceProvider"; provider: Provider }
    | { type: "sharedRepositoryRef"; ref: string }
    | { type: "sourceConfiguration"; directory: string; configuration: SharedSourceConfiguration | null; error: string | null }
    | { type: "sourceReleasesStart" }
    | { type: "sourceReleases"; releases: ReleaseOption[] }
    | { type: "sourceReleasesError"; message: string }
    | { type: "showPrereleases"; show: boolean }
    | { type: "restorePlan"; plan: LastPlan }
    | { type: "startRequest"; operation: LaunchAction | "signin" }
    | { type: "progress"; stage: string; message: string }
    | { type: "release"; release: ReleaseInfo }
    | { type: "started"; setup: SetupStartResult; target: WizardTarget }
    | { type: "status"; status: SetupStatus }
    | { type: "handshake"; handshake: Handshake | null; error: string | null }
    | { type: "finish"; result: SetupResult | null; handshake: Handshake | null }
    | { type: "error"; message: string }
    | { type: "stopping" }
    | { type: "reset" };

export const STANDARD_SHARED_REPOSITORY = "ALM4Dataverse/ALM4Dataverse";

export const initialState: SetupState = {
    phase: "prepare",
    theme: "light",
    provider: "github",
    targetKind: "repository",
    workingDirectory: "",
    selectedRepository: null,
    repositoryList: null,
    repositoryListLoading: false,
    repositoryListError: null,
    prerequisiteCheck: null,
    prerequisiteCheckLoading: false,
    prerequisiteCheckError: null,
    savedTargets: [],
    signInAccount: null,
    signInAccountProvider: null,
    operation: "setup",
    tenantId: "",
    ref: "",
    port: null,
    release: null,
    sharedRepository: STANDARD_SHARED_REPOSITORY,
    sharedSourceProvider: "github",
    sharedRepositoryRef: "stable",
    sourceConfiguration: null,
    sourceConfigurationDirectory: "",
    sourceConfigurationLoading: false,
    sourceConfigurationError: null,
    sourceReleases: [],
    sourceReleasesLoading: false,
    sourceReleasesError: null,
    showPrereleases: false,
    progressStage: "",
    progressMessage: "",
    setup: null,
    wizardTarget: null,
    handshake: null,
    handshakeError: null,
    status: null,
    result: null,
    error: null,
    isStarting: false,
    isStopping: false,
};

export function planFromState(state: SetupState): LastPlan {
    return {
        provider: state.provider,
        workingDirectory: state.workingDirectory,
        tenantId: state.tenantId,
        ref: state.ref,
        sharedRepository: state.sharedRepository,
        sharedRepositoryRef: state.sharedRepositoryRef,
        sharedSourceProvider: state.sharedSourceProvider,
    };
}

export function isLastPlan(value: unknown): value is LastPlan {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const record = value as Record<string, unknown>;
    return (
        (record["provider"] === "github" || record["provider"] === "azdo") &&
        typeof record["workingDirectory"] === "string" &&
        typeof record["tenantId"] === "string" &&
        typeof record["ref"] === "string" &&
        (record["sharedRepository"] === undefined || typeof record["sharedRepository"] === "string") &&
        (record["sharedRepositoryRef"] === undefined || typeof record["sharedRepositoryRef"] === "string") &&
        (record["sharedSourceProvider"] === undefined ||
            record["sharedSourceProvider"] === "github" ||
            record["sharedSourceProvider"] === "azdo")
    );
}

function sourceProviderFromConfiguration(configuration: SharedSourceConfiguration | null): Provider {
    const configuredProvider = configuration?.provider?.toLowerCase();
    return configuredProvider === "azdo" || configuredProvider === "azure devops" ? "azdo" : "github";
}

function sourceDefaults(
    configuration: SharedSourceConfiguration | null,
    provider: Provider,
): Pick<SetupState, "sharedRepository" | "sharedSourceProvider" | "sharedRepositoryRef"> {
    const sharedSourceProvider = sourceProviderFromConfiguration(configuration);
    if (configuration?.exists && (provider === "azdo" || sharedSourceProvider === "github")) {
        return {
            sharedRepository: configuration.repository || STANDARD_SHARED_REPOSITORY,
            sharedSourceProvider,
            sharedRepositoryRef: configuration.ref || "stable",
        };
    }
    return {
        sharedRepository: STANDARD_SHARED_REPOSITORY,
        sharedSourceProvider: "github",
        sharedRepositoryRef: "stable",
    };
}

export function setupReducer(state: SetupState, action: SetupAction): SetupState {
    switch (action.type) {
        case "theme":
            return { ...state, theme: action.theme };
        case "provider":
            return {
                ...state,
                provider: action.provider,
                selectedRepository: null,
                repositoryList: null,
                repositoryListError: null,
                prerequisiteCheck: null,
                prerequisiteCheckLoading: false,
                prerequisiteCheckError: null,
                ...sourceDefaults(state.sourceConfiguration, action.provider),
                sourceReleases: [],
                sourceReleasesLoading: false,
                sourceReleasesError: null,
            };
        case "targetKind":
            return {
                ...state,
                targetKind: action.targetKind,
                selectedRepository: null,
                ...sourceDefaults(null, state.provider),
                sourceConfiguration: null,
                sourceConfigurationDirectory: "",
                sourceConfigurationLoading: action.targetKind === "folder" && Boolean(state.workingDirectory),
                sourceConfigurationError: null,
                sourceReleases: [],
                sourceReleasesLoading: false,
                sourceReleasesError: null,
            };
        case "workingDirectory":
            return {
                ...state,
                workingDirectory: action.workingDirectory,
                ...sourceDefaults(null, state.provider),
                sourceConfiguration: null,
                sourceConfigurationDirectory: "",
                sourceConfigurationLoading: Boolean(action.workingDirectory),
                sourceConfigurationError: null,
                sourceReleases: [],
                sourceReleasesError: null,
            };
        case "repositorySelection":
            return { ...state, selectedRepository: action.repository };
        case "repositoryListStart":
            return { ...state, repositoryListLoading: true, repositoryListError: null };
        case "repositoryList":
            return {
                ...state,
                repositoryList: action.result,
                repositoryListLoading: false,
                repositoryListError: action.result.error,
                selectedRepository:
                    state.selectedRepository && action.result.repositories.some((repository) => repository.id === state.selectedRepository?.id)
                        ? state.selectedRepository
                        : null,
            };
        case "repositoryListError":
            return { ...state, repositoryListLoading: false, repositoryListError: action.message };
        case "prerequisiteCheckStart":
            return { ...state, prerequisiteCheck: null, prerequisiteCheckLoading: true, prerequisiteCheckError: null };
        case "prerequisiteCheck":
            return { ...state, prerequisiteCheck: action.result, prerequisiteCheckLoading: false, prerequisiteCheckError: null };
        case "prerequisiteCheckError":
            return { ...state, prerequisiteCheck: null, prerequisiteCheckLoading: false, prerequisiteCheckError: action.message };
        case "savedTargets":
            return { ...state, savedTargets: action.targets };
        case "signInFinished":
            return {
                ...state,
                phase: "prepare",
                operation: "setup",
                isStarting: false,
                signInAccount: action.account,
                signInAccountProvider: action.provider,
                setup: null,
                wizardTarget: null,
                handshake: null,
                handshakeError: null,
                status: null,
                error: null,
            };
        case "tenantId":
            return { ...state, tenantId: action.tenantId };
        case "ref":
            return { ...state, ref: action.ref };
        case "port":
            return { ...state, port: action.port };
        case "sharedRepository":
            return { ...state, sharedRepository: action.repository, sourceReleases: [], sourceReleasesError: null };
        case "sharedSourceProvider":
            return {
                ...state,
                sharedSourceProvider: action.provider,
                sharedRepository: "",
                sharedRepositoryRef: "",
                sourceReleases: [],
                sourceReleasesError: null,
            };
        case "sharedRepositoryRef":
            return { ...state, sharedRepositoryRef: action.ref };
        case "sourceConfiguration":
            return {
                ...state,
                sourceConfiguration: action.configuration,
                sourceConfigurationDirectory: action.directory,
                sourceConfigurationLoading: false,
                sourceConfigurationError: action.error,
                ...(state.workingDirectory === action.directory && action.configuration
                    ? sourceDefaults(action.configuration, state.provider)
                    : {}),
            };
        case "sourceReleasesStart":
            return { ...state, sourceReleasesLoading: true, sourceReleasesError: null };
        case "sourceReleases":
            return { ...state, sourceReleases: action.releases, sourceReleasesLoading: false, sourceReleasesError: null };
        case "sourceReleasesError":
            return { ...state, sourceReleases: [], sourceReleasesLoading: false, sourceReleasesError: action.message };
        case "showPrereleases":
            return { ...state, showPrereleases: action.show };
        case "restorePlan":
            return {
                ...state,
                provider: action.plan.provider,
                prerequisiteCheck: null,
                prerequisiteCheckLoading: false,
                prerequisiteCheckError: null,
                workingDirectory: action.plan.workingDirectory,
                tenantId: action.plan.tenantId,
                ref: action.plan.ref,
                sharedRepository:
                    action.plan.sharedRepository ??
                    (action.plan.sharedSourceProvider === "azdo" && action.plan.provider === "azdo"
                        ? "ALM4Dataverse"
                        : STANDARD_SHARED_REPOSITORY),
                sharedSourceProvider:
                    action.plan.sharedSourceProvider ??
                    (action.plan.provider === "azdo" && action.plan.sharedRepository && !action.plan.sharedRepository.includes("/")
                        ? "azdo"
                        : "github"),
                sharedRepositoryRef: action.plan.sharedRepositoryRef ?? "stable",
            };
        case "startRequest":
            return {
                ...state,
                phase: "starting",
                operation: action.operation,
                isStarting: true,
                error: null,
                release: null,
                progressStage: "worker",
                progressMessage: `Starting the ALM4Dataverse ${action.operation} worker…`,
                setup: null,
                wizardTarget: null,
                handshake: null,
                handshakeError: null,
                status: null,
                result: null,
            };
        case "progress":
            return { ...state, progressStage: action.stage, progressMessage: action.message };
        case "release":
            return { ...state, release: action.release };
        case "started":
            return {
                ...state,
                phase: "setup",
                isStarting: false,
                setup: action.setup,
                wizardTarget: action.target,
                progressStage: "ready",
                progressMessage: state.operation === "dashboard" ? "Dashboard is ready." : "Setup is ready.",
            };
        case "status":
            return { ...state, status: action.status };
        case "handshake":
            return { ...state, handshake: action.handshake, handshakeError: action.error };
        case "finish":
            return {
                ...state,
                phase: "done",
                isStarting: false,
                isStopping: false,
                handshake: action.handshake ?? state.handshake,
                result: action.result ?? action.handshake?.result ?? state.result,
                error: action.handshake?.error ?? state.error,
            };
        case "error":
            return {
                ...state,
                phase: "error",
                isStarting: false,
                isStopping: false,
                error: action.message,
            };
        case "stopping":
            return { ...state, isStopping: true };
        case "reset":
            return {
                ...initialState,
                theme: state.theme,
                provider: state.provider,
                targetKind: state.targetKind,
                workingDirectory: state.workingDirectory,
                sharedRepository: state.sharedRepository,
                sharedSourceProvider: state.sharedSourceProvider,
                sharedRepositoryRef: state.sharedRepositoryRef,
                sourceConfiguration: state.sourceConfiguration,
                sourceConfigurationDirectory: state.sourceConfigurationDirectory,
                sourceConfigurationLoading: state.sourceConfigurationLoading,
                sourceConfigurationError: state.sourceConfigurationError,
                sourceReleases: state.sourceReleases,
                sourceReleasesError: state.sourceReleasesError,
                showPrereleases: state.showPrereleases,
                selectedRepository: state.selectedRepository,
                repositoryList: state.repositoryList,
                repositoryListError: state.repositoryListError,
                savedTargets: state.savedTargets,
                signInAccount: state.signInAccount,
                signInAccountProvider: state.signInAccountProvider,
                tenantId: state.tenantId,
                ref: state.ref,
            };
        default:
            return state;
    }
}
