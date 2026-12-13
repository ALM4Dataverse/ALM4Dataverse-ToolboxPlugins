const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");

const shim = fs.readFileSync(
    path.join(__dirname, "..", "Alm4Dataverse.XrmToolBox", "HostShim.js"),
    "utf8",
);

function createHost() {
    const sent = [];
    const listeners = [];
    const webview = {
        postMessage(message) {
            sent.push(message);
        },
        addEventListener(type, listener) {
            listeners.push({ type, listener });
        },
    };
    const window = { chrome: { webview } };
    const context = vm.createContext({
        window,
        console,
        Map,
        Promise,
        Boolean,
        Error,
        JSON,
    });
    vm.runInContext(shim, context, { filename: "HostShim.js" });

    function dispatch(data) {
        for (const entry of listeners) {
            if (entry.type === "message") {
                entry.listener({ data });
            }
        }
    }

    return { window, sent, dispatch };
}

test("publishes the XrmToolBox host identity", () => {
    const { window } = createHost();
    assert.equal(window.__alm4dHostInfo.hostName, "XrmToolBox");
    assert.equal(window.__alm4dHostInfo.hostKind, "xrmtoolbox");
});

test("routes settings requests and responses", async () => {
    const { window, sent, dispatch } = createHost();
    const promise = window.toolboxAPI.settings.get("theme");
    const request = sent.at(-1);
    assert.equal(request.type, "request");
    assert.equal(request.method, "settings.get");
    assert.equal(request.params.key, "theme");

    dispatch({ type: "response", id: request.id, result: "dark" });
    assert.equal(await promise, "dark");
});

test("routes worker progress during connect and after the session starts", async () => {
    const { window, sent, dispatch } = createHost();
    let progress = null;
    const connecting = window.toolboxAPI.workers.connect("setup", {
        notifications: {
            "setup/progress": (payload) => {
                progress = payload;
            },
        },
    });

    const connectRequest = sent.at(-1);
    assert.equal(connectRequest.method, "worker.connect");
    const connectId = connectRequest.params.connectId;

    dispatch({
        type: "notification",
        method: "worker.notification",
        params: {
            target: connectId,
            method: "setup/progress",
            payload: { stage: "worker", message: "Downloading the worker." },
        },
    });
    assert.equal(progress.message, "Downloading the worker.");

    dispatch({
        type: "response",
        id: connectRequest.id,
        result: { sessionId: "session-1" },
    });
    const session = await connecting;

    dispatch({
        type: "notification",
        method: "worker.notification",
        params: {
            target: "session-1",
            method: "setup/progress",
            payload: { stage: "start", message: "Starting setup." },
        },
    });
    assert.equal(progress.message, "Starting setup.");

    const statusPromise = session.request("setup/status", {});
    const statusRequest = sent.at(-1);
    assert.equal(statusRequest.method, "worker.request");
    assert.equal(statusRequest.params.sessionId, "session-1");
    assert.equal(statusRequest.params.method, "setup/status");
    dispatch({ type: "response", id: statusRequest.id, result: { running: true } });
    assert.equal((await statusPromise).running, true);

    const disposePromise = session.dispose();
    const disposeRequest = sent.at(-1);
    assert.equal(disposeRequest.method, "worker.dispose");
    assert.equal(disposeRequest.params.sessionId, "session-1");
    dispatch({ type: "response", id: disposeRequest.id, result: true });
    await disposePromise;
});

test("delivers host theme changes through the events API", () => {
    const { window, dispatch } = createHost();
    const received = [];
    const listener = (_event, payload) => received.push(payload);

    window.toolboxAPI.events.on(listener);
    dispatch({
        type: "notification",
        method: "events.notification",
        params: {
            event: "settings:updated",
            data: { theme: "dark" },
            timestamp: "2026-12-13T00:00:00Z",
        },
    });

    assert.deepEqual(received, [
        {
            event: "settings:updated",
            data: { theme: "dark" },
            timestamp: "2026-12-13T00:00:00Z",
        },
    ]);

    window.toolboxAPI.events.off(listener);
    dispatch({
        type: "notification",
        method: "events.notification",
        params: { event: "settings:updated", data: { theme: "light" }, timestamp: "2026-12-13T00:00:01Z" },
    });
    assert.equal(received.length, 1);
});

test("maps file system and close guard calls", async () => {
    const { window, sent, dispatch } = createHost();

    const existsPromise = window.toolboxAPI.fileSystem.exists("C:\\work\\setup-host.json");
    const existsRequest = sent.at(-1);
    assert.equal(existsRequest.method, "fs.exists");
    assert.equal(existsRequest.params.path, "C:\\work\\setup-host.json");
    dispatch({ type: "response", id: existsRequest.id, result: true });
    assert.equal(await existsPromise, true);

    const guardPromise = window.toolboxAPI.preventClose();
    const guardRequest = sent.at(-1);
    assert.equal(guardRequest.method, "close.guard");
    dispatch({ type: "response", id: guardRequest.id, result: true });
    assert.equal(await guardPromise, true);
});

