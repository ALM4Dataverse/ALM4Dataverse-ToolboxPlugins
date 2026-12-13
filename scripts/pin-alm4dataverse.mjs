import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const repositoryRoot = process.cwd();
const repository = "ALM4Dataverse/ALM4Dataverse";
const assetNames = {
    github: "setup-github.ps1",
    azdo: "setup-azdo.ps1",
};
const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? "";
const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "alm4dataverse-toolbox-release-sync",
    "X-GitHub-Api-Version": "2022-11-28",
};
if (token) {
    headers.Authorization = `Bearer ${token}`;
}

function readArgument(name) {
    const index = process.argv.indexOf(name);
    return index >= 0 ? process.argv[index + 1]?.trim() : undefined;
}

async function githubJson(url) {
    const response = await fetch(url, { headers });
    if (!response.ok) {
        throw new Error(`GitHub returned ${response.status} for ${url}.`);
    }
    return response.json();
}

async function downloadSha256(url) {
    const response = await fetch(url, { headers: { "User-Agent": headers["User-Agent"] } });
    if (!response.ok) {
        throw new Error(`GitHub returned ${response.status} while downloading ${url}.`);
    }
    if (!response.body) {
        throw new Error(`GitHub returned no content for ${url}.`);
    }
    const hash = createHash("sha256");
    for await (const chunk of response.body) {
        hash.update(chunk);
    }
    return hash.digest("hex");
}

const requestedTag = readArgument("--tag");
const release = requestedTag
    ? await githubJson(`https://api.github.com/repos/${repository}/releases/tags/${encodeURIComponent(requestedTag.replace(/^v?/, "v"))}`)
    : await githubJson(`https://api.github.com/repos/${repository}/releases/latest`);

const tag = typeof release.tag_name === "string" ? release.tag_name.trim() : "";
if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) {
    throw new Error(`ALM4Dataverse release tag '${tag || "(missing)"}' is not a stable v<major.minor.patch> tag.`);
}
if (release.prerelease === true) {
    throw new Error(`ALM4Dataverse release ${tag} is a prerelease. Only stable releases are pinned.`);
}
if (release.draft === true) {
    throw new Error(`ALM4Dataverse release ${tag} is a draft.`);
}
const version = tag.slice(1);
const currentPinnedPath = join(repositoryRoot, "pptb/setup/pinned-release.json");
try {
    const currentPinned = JSON.parse(readFileSync(currentPinnedPath, "utf8"));
    if (typeof currentPinned.version === "string" && !process.argv.includes("--allow-downgrade")) {
        const compare = (left, right) => {
            const leftParts = left.split(".").map(Number);
            const rightParts = right.split(".").map(Number);
            for (let index = 0; index < 3; index += 1) {
                const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
                if (difference !== 0) {
                    return difference;
                }
            }
            return 0;
        };
        if (compare(version, currentPinned.version) < 0) {
            throw new Error(
                `ALM4Dataverse ${version} is older than the pinned ${currentPinned.version}. ` +
                "Pass --allow-downgrade only when moving back intentionally.",
            );
        }
    }
} catch (error) {
    if (error instanceof SyntaxError) {
        throw new Error(`The existing ${currentPinnedPath} is not valid JSON.`);
    }
    if (error.code !== "ENOENT") {
        throw error;
    }
}
const assets = new Map((release.assets ?? []).map((asset) => [asset.name, asset]));

const pinnedAssets = {};
for (const [provider, name] of Object.entries(assetNames)) {
    const asset = assets.get(name);
    if (!asset?.browser_download_url) {
        throw new Error(`ALM4Dataverse release ${tag} does not contain ${name}.`);
    }
    const sha256 = await downloadSha256(asset.browser_download_url);
    if (!/^[0-9a-f]{64}$/.test(sha256)) {
        throw new Error(`The SHA-256 for ${name} is malformed.`);
    }
    pinnedAssets[provider] = { name, sha256 };
    console.log(`Verified ${name} (${sha256.slice(0, 16)}…).`);
}

const pinned = {
    tag,
    version,
    assets: pinnedAssets,
};
writeFileSync(join(repositoryRoot, "pptb/setup/pinned-release.json"), `${JSON.stringify(pinned, null, 4)}\n`);

execFileSync(process.execPath, [join(repositoryRoot, "scripts/set-version.mjs"), version], {
    cwd: repositoryRoot,
    stdio: "inherit",
});

const changelogs = [
    {
        path: join(repositoryRoot, "pptb/setup/CHANGELOG.md"),
        line: `- Pin the setup script and shared workflow to the ALM4Dataverse ${version} release, with both provider\n  SHA-256 values embedded in the worker.`,
    },
    {
        path: join(repositoryRoot, "xrmtoolbox/setup/CHANGELOG.md"),
        line: `- Run the pinned ALM4Dataverse ${version} setup script and shared workflow.`,
    },
];
for (const changelog of changelogs) {
    const content = readFileSync(changelog.path, "utf8");
    if (content.includes(`## ${version}`)) {
        continue;
    }
    const firstSection = content.indexOf("\n## ");
    if (firstSection < 0) {
        throw new Error(`${changelog.path} does not contain a release section.`);
    }
    const entry = `\n## ${version}\n\n${changelog.line}\n`;
    writeFileSync(changelog.path, content.slice(0, firstSection) + entry + content.slice(firstSection));
}

console.log(`Pinned ALM4Dataverse ${tag} and set the tool version to ${version}.`);
console.log("Next: review the changes, then commit, tag and publish.");
