import { spawn } from "node:child_process";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

interface RpcResponse {
    jsonrpc?: string;
    id?: number | string | null;
    method?: string;
    params?: unknown;
    result?: unknown;
    error?: { code?: number; message?: string };
}

interface PendingRequest {
    resolve(value: unknown): void;
    reject(error: Error): void;
}

interface WorkerSession {
    child: ChildProcessWithoutNullStreams;
    buffer: Buffer;
    nextId: number;
    readonly pending: Map<number, PendingRequest>;
    readonly notifications: Array<{ method: string; params: unknown }>;
}

const workerDll =
    process.env["ALM4D_WORKER_DLL"] ??
    fileURLToPath(new URL("../worker/Alm4Dataverse.SetupWorker/bin/Release/net10.0/Alm4Dataverse.SetupWorker.dll", import.meta.url));
const repositoryRoot = fileURLToPath(new URL("../../..", import.meta.url));
const workingDirectory = path.resolve(process.env["ALM4D_WORKING_DIR"] ?? path.join(repositoryRoot, ".alm4dataverse-dev"));
const setupScriptDirectory = process.env["ALM4D_LOCAL_SETUP_DIRECTORY"];
const setupScripts = setupScriptDirectory
    ? {
          github: path.resolve(setupScriptDirectory, "setup-github.ps1"),
          azdo: path.resolve(setupScriptDirectory, "setup-azdo.ps1"),
      }
    : {};

const sessions = new Map<string, WorkerSession>();

function writeJson(response: ServerResponse, status: number, value: unknown): void {
    response.statusCode = status;
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.end(JSON.stringify(value));
}

function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        request.on("data", (chunk: Buffer) => chunks.push(chunk));
        request.on("end", () => {
            try {
                const text = Buffer.concat(chunks).toString("utf8");
                resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
            } catch (error) {
                reject(error instanceof Error ? error : new Error(String(error)));
            }
        });
        request.on("error", reject);
    });
}

function rpc(session: WorkerSession, method: string, params?: unknown, timeoutMs = 150_000): Promise<unknown> {
    const id = session.nextId++;
    const body = JSON.stringify({ jsonrpc: "2.0", id, method, params });
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            session.pending.delete(id);
            reject(new Error(`Worker request '${method}' timed out.`));
        }, timeoutMs);
        session.pending.set(id, {
            resolve: (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            reject: (error) => {
                clearTimeout(timer);
                reject(error);
            },
        });
        session.child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
    });
}

function handleFrame(session: WorkerSession, message: RpcResponse): void {
    if (typeof message.id === "number" && session.pending.has(message.id)) {
        const pending = session.pending.get(message.id);
        session.pending.delete(message.id);
        if (!pending) {
            return;
        }
        if (message.error) {
            pending.reject(new Error(message.error.message ?? "The setup worker returned an error."));
        } else {
            pending.resolve(message.result);
        }
        return;
    }
    if (message.method) {
        session.notifications.push({ method: message.method, params: message.params });
    }
}

function parseFrames(session: WorkerSession): void {
    for (;;) {
        const headerEnd = session.buffer.indexOf("\r\n\r\n");
        if (headerEnd < 0) {
            return;
        }
        const header = session.buffer.subarray(0, headerEnd).toString("ascii");
        const match = /Content-Length:\s*(\d+)/i.exec(header);
        if (!match?.[1]) {
            session.buffer = session.buffer.subarray(headerEnd + 4);
            continue;
        }
        const length = Number(match[1]);
        const bodyEnd = headerEnd + 4 + length;
        if (session.buffer.length < bodyEnd) {
            return;
        }
        const body = session.buffer.subarray(headerEnd + 4, bodyEnd).toString("utf8");
        session.buffer = session.buffer.subarray(bodyEnd);
        try {
            handleFrame(session, JSON.parse(body) as RpcResponse);
        } catch (error) {
            console.error("[alm4d-dev] Could not parse a worker message:", error);
        }
    }
}

function killTree(child: ChildProcessWithoutNullStreams): void {
    if (!child.pid) {
        return;
    }
    if (process.platform === "win32") {
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
        return;
    }
    try {
        // The worker is spawned as a process-group leader; this also stops its PowerShell child.
        process.kill(-child.pid, "SIGTERM");
    } catch {
        child.kill("SIGTERM");
    }
}

function stopSession(sessionId: string): void {
    const session = sessions.get(sessionId);
    if (!session) {
        return;
    }
    sessions.delete(sessionId);
    for (const pending of session.pending.values()) {
        pending.reject(new Error("The setup worker was stopped."));
    }
    session.pending.clear();
    killTree(session.child);
}

function startSession(): { sessionId: string; session: WorkerSession } {
    if (!existsSync(workerDll)) {
        throw new Error(`The setup worker is not built at ${workerDll}. Run dotnet build -c Release first.`);
    }
    const child = spawn(process.env["DOTNET_HOST_PATH"] ?? "dotnet", [workerDll], {
        cwd: repositoryRoot,
        env: { ...process.env, DOTNET_ROLL_FORWARD: "Major", ALM4D_ALLOW_LOCAL_SETUP: "1" },
        stdio: ["pipe", "pipe", "pipe"],
        detached: process.platform !== "win32",
    });
    const session: WorkerSession = {
        child,
        buffer: Buffer.alloc(0),
        nextId: 1,
        pending: new Map(),
        notifications: [],
    };
    const sessionId = `dev-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    child.stdout.on("data", (chunk: Buffer) => {
        session.buffer = Buffer.concat([session.buffer, chunk]);
        parseFrames(session);
    });
    child.stderr.on("data", (chunk: Buffer) => {
        process.stderr.write(`[setup-worker] ${chunk.toString("utf8")}`);
    });
    child.on("exit", (code) => {
        for (const pending of session.pending.values()) {
            pending.reject(new Error(`The setup worker exited (${code ?? "unknown"}).`));
        }
        session.pending.clear();
        sessions.delete(sessionId);
    });
    sessions.set(sessionId, session);
    return { sessionId, session };
}

async function handleRoute(request: IncomingMessage, response: ServerResponse, pathname: string): Promise<boolean> {
    if (pathname === "/__dev/context") {
        writeJson(response, 200, { workingDirectory, setupScripts });
        return true;
    }

    if (pathname === "/__dev/fs/exists") {
        const body = await readBody(request);
        const target = typeof body["path"] === "string" ? body["path"] : "";
        writeJson(response, 200, { exists: Boolean(target) && existsSync(target) });
        return true;
    }

    if (pathname === "/__dev/fs/read") {
        const body = await readBody(request);
        const target = typeof body["path"] === "string" ? body["path"] : "";
        try {
            writeJson(response, 200, { text: await readFile(target, "utf8") });
        } catch (error) {
            writeJson(response, 404, { error: error instanceof Error ? error.message : "File not found." });
        }
        return true;
    }

    if (pathname === "/__dev/worker/connect") {
        const { sessionId, session } = startSession();
        try {
            await rpc(session, "platform/initialize", ["jsonrpc-stdio-v1", 1], 15_000);
        } catch (error) {
            stopSession(sessionId);
            throw error;
        }
        writeJson(response, 200, { sessionId });
        return true;
    }

    if (pathname === "/__dev/worker/request") {
        const body = await readBody(request);
        const sessionId = typeof body["sessionId"] === "string" ? body["sessionId"] : "";
        const session = sessions.get(sessionId);
        if (!session) {
            writeJson(response, 404, { error: "The setup worker session is not running." });
            return true;
        }
        const method = typeof body["method"] === "string" ? body["method"] : "";
        if (!method) {
            writeJson(response, 400, { error: "A worker method is required." });
            return true;
        }
        try {
            const result = await rpc(session, method, body["params"]);
            const notifications = session.notifications.splice(0);
            writeJson(response, 200, { result, notifications });
        } catch (error) {
            const notifications = session.notifications.splice(0);
            writeJson(response, 500, {
                error: error instanceof Error ? error.message : "The setup worker request failed.",
                notifications,
            });
        }
        return true;
    }

    if (pathname === "/__dev/worker/stop") {
        const body = await readBody(request);
        const sessionId = typeof body["sessionId"] === "string" ? body["sessionId"] : "";
        const session = sessions.get(sessionId);
        if (session) {
            try {
                await rpc(session, "setup/stop", {}, 10_000);
            } catch {
                // The worker may already be gone.
            }
        }
        stopSession(sessionId);
        writeJson(response, 200, { stopped: true });
        return true;
    }

    return false;
}

export function workerBridgePlugin(): Plugin {
    return {
        name: "alm4d-dev-worker-bridge",
        apply: "serve",
        configureServer(server) {
            mkdirSync(workingDirectory, { recursive: true });
            if (!existsSync(workerDll)) {
                server.config.logger.warn(`[alm4d-dev] Worker not found at ${workerDll}. Build it with dotnet build -c Release.`);
            }
            for (const [provider, script] of Object.entries(setupScripts)) {
                if (!existsSync(script)) {
                    server.config.logger.warn(`[alm4d-dev] Local ${provider} setup script not found at ${script}.`);
                }
            }
            server.config.logger.info(`[alm4d-dev] Working directory: ${workingDirectory}`);
            server.config.logger.info(
                setupScriptDirectory
                    ? `[alm4d-dev] Local setup scripts: ${Object.values(setupScripts).join(", ")}`
                    : "[alm4d-dev] Using the latest ALM4Dataverse release (set ALM4D_LOCAL_SETUP_DIRECTORY to use local scripts).",
            );
            server.middlewares.use((request, response, next) => {
                const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
                if (!pathname.startsWith("/__dev/")) {
                    next();
                    return;
                }
                void handleRoute(request, response, pathname)
                    .then((handled) => {
                        if (!handled) {
                            writeJson(response, 404, { error: "Unknown development endpoint." });
                        }
                    })
                    .catch((error: unknown) => {
                        writeJson(response, 500, {
                            error: error instanceof Error ? error.message : "The development bridge failed.",
                        });
                    });
            });
            server.httpServer?.on("close", () => {
                for (const [sessionId, session] of [...sessions.entries()]) {
                    void rpc(session, "setup/stop", {}, 3000)
                        .catch(() => undefined)
                        .finally(() => stopSession(sessionId));
                }
            });
        },
        transformIndexHtml() {
            return [
                {
                    tag: "script",
                    children: `window.__ALM4D_DEV__ = ${JSON.stringify({ workingDirectory, setupScripts })};`,
                    injectTo: "head-prepend",
                },
            ];
        },
    };
}
