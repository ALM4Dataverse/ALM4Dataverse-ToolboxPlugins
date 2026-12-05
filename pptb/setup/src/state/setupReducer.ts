import type { WizardTarget } from "../api/wizardUrl";
import type { Handshake, LauncherOperationResult, Phase, Provider, ReleaseInfo, RepositorySummary, SavedTarget, SetupResult, SetupStartResult, SetupStatus, TargetKind, Theme } from "../types";

export interface LastPlan {
    provider: Provider;
    workingDirectory: string;
    tenantId: string;
    ref: string;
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
    savedTargets: SavedTarget[];
    signInAccount: string | null;
    operation: "setup" | "signin";
    tenantId: string;
    ref: string;
    port: number | null;
    toolPathEntries: string[];
    release: ReleaseInfo | null;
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
    | { type: "savedTargets"; targets: SavedTarget[] }
    | { type: "signInFinished"; account: string | null }
    | { type: "tenantId"; tenantId: string }
    | { type: "ref"; ref: string }
    | { type: "port"; port: number | null }
    | { type: "toolPathEntries"; entries: string[] }
    | { type: "restorePlan"; plan: LastPlan }
    | { type: "startRequest"; operation: "setup" | "signin" }
    | { type: "progress"; stage: string; message: string }
    | { type: "release"; release: ReleaseInfo }
    | { type: "started"; setup: SetupStartResult; target: WizardTarget }
    | { type: "status"; status: SetupStatus }
    | { type: "handshake"; handshake: Handshake | null; error: string | null }
    | { type: "finish"; result: SetupResult | null; handshake: Handshake | null }
    | { type: "error"; message: string }
    | { type: "stopping" }
    | { type: "reset" };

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
    savedTargets: [],
    signInAccount: null,
    operation: "setup",
    tenantId: "",
    ref: "",
    port: null,
    toolPathEntries: [],
    release: null,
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
        typeof record["ref"] === "string"
    );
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
            };
        case "targetKind":
            return { ...state, targetKind: action.targetKind, selectedRepository: null };
        case "workingDirectory":
            return { ...state, workingDirectory: action.workingDirectory };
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
        case "savedTargets":
            return { ...state, savedTargets: action.targets };
        case "signInFinished":
            return {
                ...state,
                phase: "prepare",
                operation: "setup",
                isStarting: false,
                signInAccount: action.account,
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
        case "toolPathEntries":
            return {
                ...state,
                toolPathEntries: action.entries.map((entry) => entry.trim()).filter(Boolean),
            };
        case "restorePlan":
            return {
                ...state,
                provider: action.plan.provider,
                workingDirectory: action.plan.workingDirectory,
                tenantId: action.plan.tenantId,
                ref: action.plan.ref,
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
                progressMessage: "Starting the ALM4Dataverse setup worker…",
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
                progressMessage: "Setup is ready.",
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
                selectedRepository: state.selectedRepository,
                repositoryList: state.repositoryList,
                repositoryListError: state.repositoryListError,
                savedTargets: state.savedTargets,
                signInAccount: state.signInAccount,
                tenantId: state.tenantId,
                ref: state.ref,
                toolPathEntries: state.toolPathEntries,
            };
        default:
            return state;
    }
}
