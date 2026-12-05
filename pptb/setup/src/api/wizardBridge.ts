import type { Provider, SetupResult, Theme } from "../types";

export interface WizardState {
    finished: boolean;
    provider?: Provider;
    section?: string;
    title?: string;
    repository?: string;
}

export type WizardMessage =
    | { type: "open-url"; url: string }
    | { type: "copy"; text: string }
    | { type: "state"; state: WizardState }
    | { type: "finished"; result: SetupResult }
    | { type: "heartbeat"; at: string };

export interface WizardBridge {
    dispose(): void;
    postTheme(theme: Theme): void;
}

export interface WizardBridgeOptions {
    iframe: HTMLIFrameElement;
    origin: string;
    onMessage(message: WizardMessage): void;
    onInvalid?(reason: string): void;
}

const SOURCE = "alm4dataverse-setup";
const PARENT_SOURCE = "pptb-alm4dataverse-setup";
const VERSION = 1;
const MAX_URL_LENGTH = 2048;
const MAX_COPY_LENGTH = 200_000;
const MAX_TEXT_LENGTH = 300;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(value: unknown, field: string, maxLength: number): string {
    if (typeof value !== "string" || !value || value.length > maxLength) {
        throw new Error(`Message field '${field}' is invalid.`);
    }
    return value;
}

function readOptionalText(value: unknown, field: string, maxLength: number): string | undefined {
    if (value === undefined || value === null) {
        return undefined;
    }
    if (typeof value !== "string" || value.length > maxLength) {
        throw new Error(`Message field '${field}' is invalid.`);
    }
    return value;
}

function readProvider(value: unknown): Provider | undefined {
    if (value === undefined || value === null) {
        return undefined;
    }
    if (value !== "github" && value !== "azdo") {
        throw new Error("Message provider is invalid.");
    }
    return value;
}

function parseExternalUrl(value: unknown): string {
    const raw = readText(value, "url", MAX_URL_LENGTH);
    let parsed: URL;
    try {
        parsed = new URL(raw);
    } catch {
        throw new Error("Message URL is invalid.");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("Message URL must use http or https.");
    }
    if (parsed.username || parsed.password) {
        throw new Error("Message URL must not contain credentials.");
    }
    return parsed.toString();
}

function parseResult(value: unknown): SetupResult {
    if (!isRecord(value)) {
        throw new Error("Message result is invalid.");
    }

    const repositoryUrlValue = value["repositoryUrl"];
    let repositoryUrl: string | null = null;
    if (repositoryUrlValue !== null && repositoryUrlValue !== undefined) {
        repositoryUrl = parseExternalUrl(repositoryUrlValue);
    }

    const providerValue = value["provider"];
    const provider: Provider | null =
        providerValue === "github" || providerValue === "azdo" ? providerValue : providerValue === null || providerValue === undefined ? null : (() => {
            throw new Error("Message result provider is invalid.");
        })();

    const appliedValue = value["applied"];
    if (appliedValue !== null && appliedValue !== undefined && typeof appliedValue !== "boolean") {
        throw new Error("Message result applied is invalid.");
    }

    const summaryValue = value["summary"];
    const summary =
        summaryValue === null || summaryValue === undefined ? null : readText(summaryValue, "summary", 2000);

    return {
        repositoryUrl,
        provider,
        applied: typeof appliedValue === "boolean" ? appliedValue : null,
        summary,
    };
}

export function parseWizardMessage(value: unknown): WizardMessage {
    if (!isRecord(value)) {
        throw new Error("Message is not an object.");
    }
    if (value["source"] !== SOURCE) {
        throw new Error("Message source is invalid.");
    }
    if (value["version"] !== VERSION) {
        throw new Error("Message version is unsupported.");
    }

    switch (value["type"]) {
        case "open-url":
            return { type: "open-url", url: parseExternalUrl(value["url"]) };
        case "copy":
            return {
                type: "copy",
                text: readText(value["text"], "text", MAX_COPY_LENGTH),
            };
        case "state": {
            const state = value["state"];
            if (!isRecord(state)) {
                throw new Error("Message state is invalid.");
            }
            const parsed: WizardState = { finished: state["finished"] === true };
            const provider = readProvider(state["provider"]);
            const section = readOptionalText(state["section"], "section", MAX_TEXT_LENGTH);
            const title = readOptionalText(state["title"], "title", MAX_TEXT_LENGTH);
            const repository = readOptionalText(state["repository"], "repository", MAX_TEXT_LENGTH);
            if (provider !== undefined) {
                parsed.provider = provider;
            }
            if (section !== undefined) {
                parsed.section = section;
            }
            if (title !== undefined) {
                parsed.title = title;
            }
            if (repository !== undefined) {
                parsed.repository = repository;
            }
            return { type: "state", state: parsed };
        }
        case "finished":
            return { type: "finished", result: parseResult(value["result"]) };
        case "heartbeat": {
            const at = readText(value["at"], "at", 64);
            if (Number.isNaN(Date.parse(at))) {
                throw new Error("Message heartbeat is invalid.");
            }
            return { type: "heartbeat", at };
        }
        default:
            throw new Error("Message type is unsupported.");
    }
}

export function createWizardBridge(options: WizardBridgeOptions): WizardBridge {
    const { iframe, origin, onMessage, onInvalid } = options;

    const listener = (event: MessageEvent): void => {
        if (event.source !== iframe.contentWindow) {
            return;
        }
        if (event.origin !== origin) {
            return;
        }
        try {
            const message = parseWizardMessage(event.data);
            onMessage(message);
        } catch (error) {
            onInvalid?.(error instanceof Error ? error.message : "The setup wizard sent an invalid message.");
        }
    };

    window.addEventListener("message", listener);

    return {
        dispose(): void {
            window.removeEventListener("message", listener);
        },
        postTheme(theme: Theme): void {
            iframe.contentWindow?.postMessage(
                {
                    source: PARENT_SOURCE,
                    version: VERSION,
                    type: "theme",
                    theme,
                },
                origin,
            );
        },
    };
}
