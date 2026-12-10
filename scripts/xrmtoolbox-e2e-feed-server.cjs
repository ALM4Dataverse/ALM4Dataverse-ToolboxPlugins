const http = require("http");
const fs = require("fs");
const path = require("path");

function parseArgs(argv) {
    const args = {};
    for (let index = 0; index < argv.length; index++) {
        const value = argv[index];
        if (!value.startsWith("--")) {
            continue;
        }
        const key = value.slice(2);
        const next = argv[index + 1];
        args[key] = next && !next.startsWith("--") ? next : "true";
        if (next && !next.startsWith("--")) {
            index++;
        }
    }
    return args;
}

const args = parseArgs(process.argv.slice(2));
const root = path.resolve(args.root || process.cwd());
const port = Number(args.port || 8099);
const feedPath = path.join(root, "feed.json");

function readFeed() {
    const raw = fs.readFileSync(feedPath, "utf8");
    const feed = JSON.parse(raw);
    return feed.value && feed.value.length > 0 ? feed.value[0] : {};
}

function packageIndex() {
    const index = new Map();
    for (const file of fs.readdirSync(root)) {
        if (file.toLowerCase().endsWith(".nupkg")) {
            index.set(file.toLowerCase(), path.join(root, file));
        }
    }
    return index;
}

const packages = packageIndex();
const plugin = readFeed();
const pluginId = plugin["mctools_nugetid"] || "Alm4Dataverse.XrmToolBox";
const pluginVersion = plugin["mctools_version"] || "1.5.0";
const xrmToolBoxVersion = plugin["mctools_xrmtoolboxversiondependency"] || "1.2026.9.78";

function sendJson(response, value) {
    const body = Buffer.from(JSON.stringify(value));
    response.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": body.length,
        "Cache-Control": "no-store",
    });
    response.end(body);
}

function sendFile(response, file) {
    fs.readFile(file, (error, data) => {
        if (error) {
            response.writeHead(404);
            response.end("Not found");
            return;
        }
        response.writeHead(200, {
            "Content-Type": file.toLowerCase().endsWith(".nupkg")
                ? "application/octet-stream"
                : "application/json; charset=utf-8",
            "Content-Length": data.length,
            "Cache-Control": "no-store",
        });
        response.end(data);
    });
}

function flatContainerUrl(id, version, fileName) {
    return `http://127.0.0.1:${port}/v3/flatcontainer/${encodeURIComponent(id.toLowerCase())}/${encodeURIComponent(version.toLowerCase())}/${encodeURIComponent(fileName.toLowerCase())}`;
}

function packageUrlFor(id, version) {
    const expected = `${id}.${version}.nupkg`.toLowerCase();
    if (packages.has(expected)) {
        return flatContainerUrl(id, version, expected);
    }
    return null;
}

const server = http.createServer((request, response) => {
    const requestUrl = new URL(request.url || "/", `http://127.0.0.1:${port}`);
    const pathname = decodeURIComponent(requestUrl.pathname);
    console.log(`${request.method} ${requestUrl.pathname}${requestUrl.search}`);

    if (pathname === "/feed.json") {
        sendFile(response, feedPath);
        return;
    }

    if (pathname === "/v3/index.json") {
        sendJson(response, {
            version: "3.0.0",
            resources: [
                {
                    "@id": `http://127.0.0.1:${port}/v3/flatcontainer/`,
                    "@type": "PackageBaseAddress/3.0.0",
                },
            ],
        });
        return;
    }

    const flat = /^\/v3\/flatcontainer\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (flat) {
        const fileName = flat[3].toLowerCase();
        const file = packages.get(fileName);
        if (file) {
            sendFile(response, file);
            return;
        }
        response.writeHead(404);
        response.end("Not found");
        return;
    }

    if (pathname === "/v2/query") {
        const id = requestUrl.searchParams.get("q") || pluginId;
        sendJson(response, {
            data: [
                {
                    id,
                    registration: `http://127.0.0.1:${port}/v2/registration/${encodeURIComponent(id)}`,
                },
            ],
        });
        return;
    }

    const registration = /^\/v2\/registration\/([^/]+)$/.exec(pathname);
    if (registration) {
        const id = decodeURIComponent(registration[1]);
        const contentUrl = packageUrlFor(id, pluginVersion);
        sendJson(response, {
            items: [
                {
                    items: [
                        {
                            "@id": `http://127.0.0.1:${port}/v2/registration/${encodeURIComponent(id)}/${encodeURIComponent(pluginVersion)}.json`,
                            catalogEntry: {
                                version: pluginVersion,
                                listed: true,
                                dependencyGroups: [
                                    {
                                        dependencies: [
                                            {
                                                id: "XrmToolBoxPackage",
                                                range: `[${xrmToolBoxVersion}, )`,
                                            },
                                        ],
                                    },
                                ],
                            },
                            packageContent: contentUrl,
                        },
                    ],
                },
            ],
        });
        return;
    }

    const registrationVersion = /^\/v2\/registration\/([^/]+)\/([^/]+)\.json$/.exec(pathname);
    if (registrationVersion) {
        const id = decodeURIComponent(registrationVersion[1]);
        const version = decodeURIComponent(registrationVersion[2]);
        sendJson(response, {
            packageContent: packageUrlFor(id, version),
            catalogEntry: `http://127.0.0.1:${port}/v2/catalog/${encodeURIComponent(id)}/${encodeURIComponent(version)}`,
        });
        return;
    }

    const catalog = /^\/v2\/catalog\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (catalog) {
        sendJson(response, {
            id: decodeURIComponent(catalog[1]),
            version: decodeURIComponent(catalog[2]),
            releaseNotes: "Local XrmToolBox end-to-end test feed.",
        });
        return;
    }

    const packageFile = /^\/packages\/([^/]+\.nupkg)$/.exec(pathname);
    if (packageFile) {
        const file = packages.get(packageFile[1].toLowerCase());
        if (file) {
            sendFile(response, file);
            return;
        }
    }

    response.writeHead(404);
    response.end("Not found");
});

server.listen(port, "127.0.0.1", () => {
    console.log(`XrmToolBox E2E feed listening on http://127.0.0.1:${port}/`);
    console.log(`Plugin ${pluginId} ${pluginVersion}; packages: ${packages.size}`);
});
