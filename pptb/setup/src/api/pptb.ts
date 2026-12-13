import type { HandshakeReadResult } from "./handshake";
import { readHandshake } from "./handshake";
import type { Theme } from "../types";

export interface HostConnection {
    id: string;
    name: string;
    url: string;
    environment: string;
}

export interface HostNotification {
    title: string;
    body: string;
    type?: "info" | "success" | "warning" | "error";
    duration?: number;
}

export interface HostWorkerSession {
    ready: Promise<void>;
    request<T = unknown>(method: string, params?: unknown): Promise<T>;
    notify(method: string, params?: unknown): Promise<void>;
    stop(): Promise<void>;
    dispose(): Promise<void>;
}

export interface HostWorkerOptions {
    notifications?: Record<string, (params: unknown) => void>;
}

export interface Host {
    kind: "desktop" | "vscode" | "browser";
    isAvailable: boolean;
    isDesktop: boolean;
    /** Product name for host-specific copy. Defaults to Power Platform ToolBox. */
    hostName?: string;
    /** Identifies the embedding host so shared copy can stay accurate. */
    hostKind?: "pptb" | "xrmtoolbox";
    getTheme(): Promise<Theme>;
    onThemeChange(callback: (theme: Theme) => void): () => void;
    chooseFolder(defaultPath?: string): Promise<string | null>;
    copyText(text: string): Promise<void>;
    openExternal(url: string): Promise<void>;
    notify(options: HostNotification): Promise<void>;
    guardClose(): Promise<void>;
    releaseClose(): Promise<void>;
    readHandshake(workingDirectory: string): Promise<HandshakeReadResult>;
    getConnections(): Promise<HostConnection[]>;
    connectWorker(options: HostWorkerOptions): Promise<HostWorkerSession>;
    getSetting<T>(key: string): Promise<T | undefined>;
    setSetting(key: string, value: unknown): Promise<void>;
}

function detectKind(): "desktop" | "vscode" | "browser" {
    const hasVsCodeApi = typeof (window as unknown as { acquireVsCodeApi?: unknown }).acquireVsCodeApi === "function";
    if (hasVsCodeApi || window.location.protocol === "vscode-webview:") {
        return "vscode";
    }
    if (typeof window.toolboxAPI !== "undefined") {
        return "desktop";
    }
    return "browser";
}

function requireApi(): ToolBoxAPI.API {
    if (typeof window.toolboxAPI === "undefined") {
        throw new Error("Power Platform ToolBox is not available in this window.");
    }
    return window.toolboxAPI;
}

export function createHost(): Host {
    const kind = detectKind();
    const isAvailable = typeof window.toolboxAPI !== "undefined";
    const hostInfo = (
        window as unknown as {
            __alm4dHostInfo?: { hostName?: string; hostKind?: "pptb" | "xrmtoolbox" };
        }
    ).__alm4dHostInfo;

    return {
        kind,
        isAvailable,
        isDesktop: kind === "desktop",
        hostName: hostInfo?.hostName ?? "Power Platform ToolBox",
        hostKind: hostInfo?.hostKind ?? "pptb",
        async getTheme(): Promise<Theme> {
            if (!isAvailable) {
                return "light";
            }
            try {
                return await requireApi().utils.getCurrentTheme();
            } catch {
                return "light";
            }
        },
        onThemeChange(callback: (theme: Theme) => void): () => void {
            if (!isAvailable) {
                return () => undefined;
            }
            const api = requireApi();
            if (typeof api.events?.on !== "function") {
                return () => undefined;
            }
            const handler = (_event: unknown, payload: ToolBoxAPI.ToolBoxEventPayload): void => {
                if (payload?.event !== "settings:updated") {
                    return;
                }
                const data = payload.data as { theme?: unknown } | string | null | undefined;
                const theme = typeof data === "string" ? data : data && typeof data === "object" ? data.theme : undefined;
                if (theme === "light" || theme === "dark") {
                    callback(theme);
                }
            };
            api.events.on(handler);
            return () => {
                try {
                    api.events.off(handler);
                } catch {
                    // The host may already have unloaded the tool.
                }
            };
        },
        async chooseFolder(defaultPath?: string): Promise<string | null> {
            const options: ToolBoxAPI.SelectPathOptions = {
                type: "folder",
                title: "Select the folder where ALM4Dataverse setup should run",
                buttonLabel: "Use this folder",
            };
            if (defaultPath) {
                options.defaultPath = defaultPath;
            }
            return requireApi().fileSystem.selectPath(options);
        },
        async copyText(text: string): Promise<void> {
            await requireApi().utils.copyToClipboard(text);
        },
        async openExternal(url: string): Promise<void> {
            const parsed = new URL(url);
            if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
                throw new Error("Only http and https links can be opened.");
            }
            try {
                await requireApi().utils.openInConnectionBrowser(url);
            } catch {
                window.open(url, "_blank", "noopener,noreferrer");
            }
        },
        async notify(options: HostNotification): Promise<void> {
            if (!isAvailable) {
                return;
            }
            await requireApi().utils.showNotification(options);
        },
        async guardClose(): Promise<void> {
            if (!isAvailable) {
                return;
            }
            await requireApi().preventClose();
        },
        async releaseClose(): Promise<void> {
            if (!isAvailable) {
                return;
            }
            await requireApi().releasePreventClose();
        },
        async readHandshake(workingDirectory: string): Promise<HandshakeReadResult> {
            return readHandshake(requireApi().fileSystem, workingDirectory);
        },
        async getConnections(): Promise<HostConnection[]> {
            if (!isAvailable) {
                return [];
            }
            const connections = await requireApi().connections.getConnections();
            return connections
                .filter((connection): connection is ToolBoxAPI.Connection => connection !== null)
                .map((connection) => ({
                    id: connection.id,
                    name: connection.name,
                    url: connection.url,
                    environment: connection.environment,
                }));
        },
        async connectWorker(options: HostWorkerOptions): Promise<HostWorkerSession> {
            const session = await requireApi().workers.connect("setup", options);
            return session;
        },
        async getSetting<T>(key: string): Promise<T | undefined> {
            if (!isAvailable) {
                return undefined;
            }
            try {
                const value = await requireApi().settings.get(key);
                return value as T | undefined;
            } catch {
                return undefined;
            }
        },
        async setSetting(key: string, value: unknown): Promise<void> {
            if (!isAvailable) {
                return;
            }
            await requireApi().settings.set(key, value);
        },
    };
}
