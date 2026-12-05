import type { WizardTarget } from "../api/wizardUrl";
import type { Handshake, Phase, Provider, ReleaseInfo, SetupResult, SetupStartResult, SetupStatus, Theme } from "../types";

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
    workingDirectory: string;
    tenantId: string;
    ref: string;
    port: number | null;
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
    | { type: "workingDirectory"; workingDirectory: string }
    | { type: "tenantId"; tenantId: string }
    | { type: "ref"; ref: string }
    | { type: "port"; port: number | null }
    | { type: "restorePlan"; plan: LastPlan }
    | { type: "startRequest" }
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
    workingDirectory: "",
    tenantId: "",
    ref: "",
    port: null,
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
            return { ...state, provider: action.provider };
        case "workingDirectory":
            return { ...state, workingDirectory: action.workingDirectory };
        case "tenantId":
            return { ...state, tenantId: action.tenantId };
        case "ref":
            return { ...state, ref: action.ref };
        case "port":
            return { ...state, port: action.port };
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
                workingDirectory: state.workingDirectory,
                tenantId: state.tenantId,
                ref: state.ref,
            };
        default:
            return state;
    }
}
