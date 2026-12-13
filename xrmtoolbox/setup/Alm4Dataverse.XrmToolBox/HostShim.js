(function () {
    "use strict";

    if (window.__alm4dXrmToolBoxShimInstalled) {
        return;
    }
    window.__alm4dXrmToolBoxShimInstalled = true;
    window.__alm4dHostInfo = { hostName: "XrmToolBox", hostKind: "xrmtoolbox" };

    var pending = new Map();
    var workerHandlers = new Map();
    var eventHandlers = [];
    var nextId = 1;
    var connectSequence = 0;

    function bridge() {
        if (!window.chrome || !window.chrome.webview) {
            throw new Error("The XrmToolBox host bridge is not available.");
        }
        return window.chrome.webview;
    }

    function post(message) {
        bridge().postMessage(message);
    }

    function rpc(method, params) {
        return new Promise(function (resolve, reject) {
            var id = nextId++;
            pending.set(id, { resolve: resolve, reject: reject });
            try {
                post({ type: "request", id: id, method: method, params: params || {} });
            } catch (error) {
                pending.delete(id);
                reject(error);
            }
        });
    }

    bridge().addEventListener("message", function (event) {
        var message = event.data;
        if (!message || typeof message !== "object") {
            return;
        }

        if (message.type === "response" && pending.has(message.id)) {
            var entry = pending.get(message.id);
            pending.delete(message.id);
            if (message.error) {
                entry.reject(new Error(message.error));
            } else {
                entry.resolve(message.result);
            }
            return;
        }

        if (message.type === "notification" && message.method === "events.notification") {
            var eventPayload = message.params || {};
            for (var index = 0; index < eventHandlers.length; index += 1) {
                var eventHandler = eventHandlers[index];
                try {
                    eventHandler(null, eventPayload);
                } catch (error) {
                    console.error("ALM4Dataverse host event handler failed.", error);
                }
            }
            return;
        }

        if (message.type === "notification" && message.method === "worker.notification") {
            var payload = message.params || {};
            var handlers = workerHandlers.get(payload.target);
            var handler = handlers && handlers[payload.method];
            if (typeof handler === "function") {
                try {
                    handler(payload.payload);
                } catch (error) {
                    console.error("ALM4Dataverse worker notification handler failed.", error);
                }
            }
        }
    });

    function connectWorker(name, options) {
        var connectId = "connect-" + (++connectSequence);
        var handlers = options && options.notifications ? options.notifications : {};
        workerHandlers.set(connectId, handlers);

        return rpc("worker.connect", { connectId: connectId, name: name, options: options || {} })
            .then(function (result) {
                var sessionId = result.sessionId;
                var registered = workerHandlers.get(connectId) || handlers;
                workerHandlers.delete(connectId);
                workerHandlers.set(sessionId, registered);
                return {
                    ready: Promise.resolve(),
                    request: function (method, params) {
                        return rpc("worker.request", {
                            sessionId: sessionId,
                            method: method,
                            params: params || {},
                        });
                    },
                    notify: function (method, params) {
                        return rpc("worker.notify", {
                            sessionId: sessionId,
                            method: method,
                            params: params || {},
                        });
                    },
                    stop: function () {
                        return rpc("worker.stop", { sessionId: sessionId });
                    },
                    dispose: function () {
                        return rpc("worker.dispose", { sessionId: sessionId }).finally(function () {
                            workerHandlers.delete(sessionId);
                        });
                    },
                };
            })
            .catch(function (error) {
                workerHandlers.delete(connectId);
                throw error;
            });
    }

    var toolboxAPI = {
        workers: {
            connect: function (workerId, options) {
                return connectWorker(workerId, options);
            },
            start: function () {
                return Promise.reject(new Error("Not used by this tool."));
            },
            send: function () {
                return Promise.reject(new Error("Not used by this tool."));
            },
            onMessage: function () {
                return function () {};
            },
            onExit: function () {
                return function () {};
            },
            stop: function () {
                return Promise.resolve();
            },
            dispose: function () {
                return Promise.resolve();
            },
        },
        connections: {
            getConnections: function () {
                return Promise.resolve([]);
            },
        },
        fileSystem: {
            selectPath: function (options) {
                return rpc("folder.select", {
                    defaultPath: options && options.defaultPath,
                });
            },
            exists: function (path) {
                return rpc("fs.exists", { path: path }).then(Boolean);
            },
            readText: function (path) {
                return rpc("fs.readText", { path: path });
            },
        },
        settings: {
            get: function (key) {
                return rpc("settings.get", { key: key });
            },
            set: function (key, value) {
                return rpc("settings.set", { key: key, value: value });
            },
        },
        events: {
            on: function (callback) {
                if (typeof callback === "function" && eventHandlers.indexOf(callback) < 0) {
                    eventHandlers.push(callback);
                }
            },
            off: function (callback) {
                var index = eventHandlers.indexOf(callback);
                if (index >= 0) {
                    eventHandlers.splice(index, 1);
                }
            },
        },
        utils: {
            getCurrentTheme: function () {
                return rpc("theme.get");
            },
            copyToClipboard: function (text) {
                return rpc("clipboard.write", { text: text });
            },
            openInConnectionBrowser: function (url) {
                return rpc("external.open", { url: url });
            },
            showNotification: function (options) {
                return rpc("notification.show", options || {});
            },
        },
        preventClose: function () {
            return rpc("close.guard");
        },
        releasePreventClose: function () {
            return rpc("close.release");
        },
    };

    window.toolboxAPI = toolboxAPI;
})();
