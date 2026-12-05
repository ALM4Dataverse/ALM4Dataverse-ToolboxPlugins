export {};

interface DevContext {
    workingDirectory: string;
    setupScripts?: { github?: string; azdo?: string };
}

interface WorkerNotification {
    method: string;
    params?: unknown;
}

declare global {
    interface Window {
        __ALM4D_DEV__?: DevContext;
    }
}

const context = window.__ALM4D_DEV__;

async function post<T>(path: string, body?: unknown): Promise<T> {
    const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body ?? {}),
    });
    const payload = (await response.json()) as T & { error?: string; notifications?: WorkerNotification[] };
    if (!response.ok) {
        throw new Error(payload.error ?? `Development host request failed (${response.status}).`);
    }
    return payload;
}

function readSettings(): Record<string, unknown> {
    try {
        const raw = localStorage.getItem("alm4d.dev.settings");
        return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

function writeSettings(settings: Record<string, unknown>): void {
    try {
        localStorage.setItem("alm4d.dev.settings", JSON.stringify(settings));
    } catch {
        // The development host can still run when storage is unavailable.
    }
}

const settings = readSettings();
if (context?.setupScripts && Object.keys(context.setupScripts).length > 0) {
    settings["localSetupScripts"] = context.setupScripts;
} else {
    delete settings["localSetupScripts"];
    delete settings["localSetupScriptPath"];
    writeSettings(settings);
}

const toolboxAPI = {
    workers: {
        async connect(_workerId: string, options?: ToolBoxAPI.WorkerSessionOptions): Promise<ToolBoxAPI.WorkerSession> {
            const { sessionId } = await post<{ sessionId: string }>("/__dev/worker/connect");
            const dispatchNotifications = (notifications?: WorkerNotification[]): void => {
                for (const notification of notifications ?? []) {
                    options?.notifications?.[notification.method]?.(notification.params);
                }
            };
            return {
                ready: Promise.resolve(),
                async request<T = unknown>(method: string, params?: unknown): Promise<T> {
                    try {
                        const result = await post<{ result: T; notifications?: WorkerNotification[] }>("/__dev/worker/request", {
                            sessionId,
                            method,
                            params,
                        });
                        dispatchNotifications(result.notifications);
                        return result.result;
                    } catch (error) {
                        if (error instanceof Error) {
                            throw error;
                        }
                        throw new Error(String(error));
                    }
                },
                async notify(): Promise<void> {
                    // The tool only consumes worker notifications.
                },
                async stop(): Promise<void> {
                    await post("/__dev/worker/stop", { sessionId });
                },
                async dispose(): Promise<void> {
                    await post("/__dev/worker/stop", { sessionId });
                },
                cancel(): void {
                    // Cancellation is handled by setup/stop.
                },
            };
        },
        async start(): Promise<ToolBoxAPI.WorkerStart> {
            throw new Error("Not used by this tool.");
        },
        async send(): Promise<void> {
            throw new Error("Not used by this tool.");
        },
        onMessage(): () => void {
            return () => undefined;
        },
        onExit(): () => void {
            return () => undefined;
        },
        async stop(): Promise<void> {
            // Sessions are stopped through the session object.
        },
        async dispose(): Promise<void> {
            // Sessions are stopped through the session object.
        },
    },
    connections: {
        async getConnections(): Promise<Array<ToolBoxAPI.Connection | null>> {
            return [];
        },
        async getActiveConnection(): Promise<ToolBoxAPI.Connection | null> {
            return null;
        },
        async getSecondaryConnection(): Promise<ToolBoxAPI.Connection | null> {
            return null;
        },
        async getConnection(): Promise<ToolBoxAPI.Connection | null> {
            return null;
        },
    },
    utils: {
        async showNotification(options: ToolBoxAPI.NotificationOptions): Promise<void> {
            console.info(`[notification] ${options.title}: ${options.body}`);
        },
        async copyToClipboard(text: string): Promise<void> {
            await navigator.clipboard.writeText(text);
        },
        async getCurrentTheme(): Promise<"light" | "dark"> {
            return "dark";
        },
        async openInConnectionBrowser(url: string): Promise<void> {
            window.open(url, "_blank", "noopener,noreferrer");
        },
        async executeParallel<T>(...operations: Array<Promise<T> | (() => Promise<T>)>): Promise<T[]> {
            return Promise.all(operations.map((operation) => (typeof operation === "function" ? operation() : operation)));
        },
    },
    fileSystem: {
        async readText(path: string): Promise<string> {
            const result = await post<{ text: string }>("/__dev/fs/read", { path });
            return result.text;
        },
        async exists(path: string): Promise<boolean> {
            const result = await post<{ exists: boolean }>("/__dev/fs/exists", { path });
            return result.exists;
        },
        async selectPath(): Promise<string | null> {
            return context?.workingDirectory ?? null;
        },
        async readBinary(): Promise<Buffer> {
            throw new Error("Not used by this tool.");
        },
        async stat(): Promise<{ type: "file" | "directory"; size: number; mtime: string }> {
            throw new Error("Not used by this tool.");
        },
        async readDirectory(): Promise<Array<{ name: string; type: "file" | "directory" }>> {
            return [];
        },
        async writeText(): Promise<void> {
            throw new Error("Not used by this tool.");
        },
        async createDirectory(): Promise<void> {
            throw new Error("Not used by this tool.");
        },
        async writeBinary(): Promise<void> {
            throw new Error("Not used by this tool.");
        },
        async delete(): Promise<void> {
            throw new Error("Not used by this tool.");
        },
    },
    settings: {
        async getAll(): Promise<Record<string, unknown>> {
            return { ...settings };
        },
        async get(key: string): Promise<unknown> {
            return settings[key];
        },
        async set(key: string, value: unknown): Promise<void> {
            settings[key] = value;
            writeSettings(settings);
        },
        async setAll(value: Record<string, unknown>): Promise<void> {
            for (const key of Object.keys(settings)) {
                delete settings[key];
            }
            Object.assign(settings, value);
            writeSettings(settings);
        },
    },
    events: {
        on(): () => void {
            return () => undefined;
        },
        off(): void {
            // No host events in the development bridge.
        },
        emit(): Promise<void> {
            return Promise.resolve();
        },
    },
    terminal: {
        async create(): Promise<never> {
            throw new Error("The development bridge does not expose the terminal API.");
        },
    },
    async preventClose(): Promise<boolean> {
        return true;
    },
    async releasePreventClose(): Promise<boolean> {
        return true;
    },
};

window.toolboxAPI = toolboxAPI as unknown as ToolBoxAPI.API;
