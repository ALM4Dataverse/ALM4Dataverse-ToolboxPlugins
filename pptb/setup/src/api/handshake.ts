import type { BrowserAccess, Handshake, Provider, SetupResult } from "../types";
import { joinPath } from "./paths";
import { parseWizardUrl } from "./wizardUrl";

export const HANDSHAKE_FILE_NAME = "setup-host.json";
export const HANDSHAKE_MAX_AGE_MS = 30_000;

export interface FileSystemReadLike {
    exists(path: string): Promise<boolean>;
    readText(path: string): Promise<string>;
}

export interface HandshakeReadResult {
    handshake: Handshake | null;
    error: string | null;
    path: string;
}

const PROVIDERS: ReadonlySet<string> = new Set(["github", "azdo"]);
const BROWSER_ACCESS: ReadonlySet<string> = new Set(["Local", "CloudShell", "DevContainer"]);

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, key: string): string {
    const value = record[key];
    if (typeof value !== "string") {
        throw new Error(`Handshake field '${key}' must be a string.`);
    }
    return value;
}

function readNullableString(record: Record<string, unknown>, key: string): string | null {
    const value = record[key];
    if (value === null) {
        return null;
    }
    if (typeof value !== "string") {
        throw new Error(`Handshake field '${key}' must be a string or null.`);
    }
    return value;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean {
    const value = record[key];
    if (typeof value !== "boolean") {
        throw new Error(`Handshake field '${key}' must be a boolean.`);
    }
    return value;
}

function readInteger(record: Record<string, unknown>, key: string, minimum: number, maximum: number): number {
    const value = record[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum) {
        throw new Error(`Handshake field '${key}' must be an integer between ${minimum} and ${maximum}.`);
    }
    return value;
}

function readDate(record: Record<string, unknown>, key: string): string {
    const value = readString(record, key);
    if (Number.isNaN(Date.parse(value))) {
        throw new Error(`Handshake field '${key}' must be an ISO date.`);
    }
    return value;
}

function parseResult(value: unknown): SetupResult | null {
    if (value === null) {
        return null;
    }
    if (!isRecord(value)) {
        throw new Error("Handshake field 'result' must be an object or null.");
    }

    const repositoryUrl = readNullableString(value, "repositoryUrl");
    if (repositoryUrl !== null) {
        let parsed: URL;
        try {
            parsed = new URL(repositoryUrl);
        } catch {
            throw new Error("Handshake result repositoryUrl must be a valid URL.");
        }
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
            throw new Error("Handshake result repositoryUrl must use http or https.");
        }
    }

    const providerValue = value["provider"];
    const provider: Provider | null =
        providerValue === null ? null : typeof providerValue === "string" && PROVIDERS.has(providerValue) ? (providerValue as Provider) : null;
    if (providerValue !== null && provider === null) {
        throw new Error("Handshake result provider must be github, azdo or null.");
    }

    const appliedValue = value["applied"];
    if (appliedValue !== null && typeof appliedValue !== "boolean") {
        throw new Error("Handshake result applied must be a boolean or null.");
    }

    return {
        repositoryUrl,
        provider,
        applied: appliedValue === null ? null : (appliedValue as boolean),
        summary: readNullableString(value, "summary"),
    };
}

/**
 * Validates the handshake written by the ALM4Dataverse setup host.
 * It must never trust a file that points the embedded browser at another origin.
 */
export function parseHandshake(value: unknown): Handshake {
    if (!isRecord(value)) {
        throw new Error("The setup handshake is not an object.");
    }
    if (value["schemaVersion"] !== 1) {
        throw new Error("The setup handshake uses an unsupported schema version.");
    }
    if (value["product"] !== "ALM4Dataverse") {
        throw new Error("The setup handshake does not belong to ALM4Dataverse.");
    }

    const providerValue = readString(value, "provider");
    if (!PROVIDERS.has(providerValue)) {
        throw new Error("The setup handshake has an unknown provider.");
    }
    const browserAccessValue = readString(value, "browserAccess");
    if (!BROWSER_ACCESS.has(browserAccessValue)) {
        throw new Error("The setup handshake has an unknown browser access mode.");
    }

    const finished = readBoolean(value, "finished");
    const cancelled = readBoolean(value, "cancelled");
    const url = readString(value, "url");
    const token = readString(value, "token");
    const port = readInteger(value, "port", 1, 65535);

    if (!finished && !cancelled) {
        const target = parseWizardUrl(url);
        if (target.token !== token) {
            throw new Error("The setup handshake token does not match its URL.");
        }
        if (target.port !== port) {
            throw new Error("The setup handshake port does not match its URL.");
        }
    }

    return {
        schemaVersion: 1,
        product: "ALM4Dataverse",
        provider: providerValue as Provider,
        setupVersion: readString(value, "setupVersion"),
        sharedRef: readString(value, "sharedRef"),
        browserAccess: browserAccessValue as BrowserAccess,
        url,
        token,
        port,
        pid: readInteger(value, "pid", 1, Number.MAX_SAFE_INTEGER),
        workingDirectory: readString(value, "workingDirectory"),
        applicationRepository: readNullableString(value, "applicationRepository"),
        startedAt: readDate(value, "startedAt"),
        updatedAt: readDate(value, "updatedAt"),
        finished,
        cancelled,
        error: readNullableString(value, "error"),
        result: parseResult(value["result"]),
    };
}

export function isHandshakeStale(handshake: Handshake, now: number = Date.now(), maxAgeMs: number = HANDSHAKE_MAX_AGE_MS): boolean {
    if (handshake.finished || handshake.cancelled) {
        return false;
    }
    return now - Date.parse(handshake.updatedAt) > maxAgeMs;
}

export function isHandshakeUsable(handshake: Handshake, now: number = Date.now()): boolean {
    return !handshake.finished && !handshake.cancelled && handshake.browserAccess === "Local" && !isHandshakeStale(handshake, now);
}

export function handshakePath(workingDirectory: string): string {
    return joinPath(workingDirectory, ".alm4dataverse", HANDSHAKE_FILE_NAME);
}

export async function readHandshake(fileSystem: FileSystemReadLike, workingDirectory: string): Promise<HandshakeReadResult> {
    const path = handshakePath(workingDirectory);
    try {
        if (!(await fileSystem.exists(path))) {
            return { handshake: null, error: null, path };
        }
        const raw = await fileSystem.readText(path);
        return { handshake: parseHandshake(JSON.parse(raw)), error: null, path };
    } catch (error) {
        return {
            handshake: null,
            error: error instanceof Error ? error.message : "The setup handshake could not be read.",
            path,
        };
    }
}
