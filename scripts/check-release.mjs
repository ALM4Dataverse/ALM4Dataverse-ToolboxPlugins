import { readFileSync } from "node:fs";
import { join } from "node:path";

const repositoryRoot = process.cwd();
const requestedTag = (process.argv[2] ?? "").trim();
const packageJson = JSON.parse(readFileSync(join(repositoryRoot, "pptb/setup/package.json"), "utf8"));
const pptbConfig = JSON.parse(readFileSync(join(repositoryRoot, "pptb/setup/pptb.config.json"), "utf8"));
const project = readFileSync(
    join(repositoryRoot, "pptb/setup/worker/Alm4Dataverse.SetupWorker/Alm4Dataverse.SetupWorker.csproj"),
    "utf8",
);
const packageLock = JSON.parse(readFileSync(join(repositoryRoot, "package-lock.json"), "utf8"));
const pinned = JSON.parse(readFileSync(join(repositoryRoot, "pptb/setup/pinned-release.json"), "utf8"));

function parseStableVersion(value) {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value ?? "");
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

function compareVersions(left, right) {
    return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

const toolVersion = parseStableVersion(packageJson.version);
if (!toolVersion) {
    console.error(`Package version "${packageJson.version}" must be a stable major.minor.patch version.`);
    process.exit(1);
}

const pinnedVersion = parseStableVersion(pinned.version);
if (!pinnedVersion) {
    console.error(`Pinned ALM4Dataverse version "${pinned.version}" must be a stable major.minor.patch version.`);
    process.exit(1);
}

if (pinned.tag !== `v${pinned.version}`) {
    console.error(
        `The pinned ALM4Dataverse release tag (${pinned.tag ?? "missing"}) does not match pinned version ${pinned.version}.`,
    );
    process.exit(1);
}

if (compareVersions(toolVersion, pinnedVersion) < 0) {
    console.error(
        `Tool version ${packageJson.version} cannot be older than the pinned ALM4Dataverse release ${pinned.version}.`,
    );
    process.exit(1);
}

if (toolVersion[0] !== pinnedVersion[0] || toolVersion[1] !== pinnedVersion[1]) {
    console.error(
        `Tool version ${packageJson.version} must share the pinned ALM4Dataverse major.minor version ${pinned.version}. ` +
        "Run npm run pin:release to move to a new upstream release.",
    );
    process.exit(1);
}
for (const provider of ["github", "azdo"]) {
    const asset = pinned.assets?.[provider];
    if (!asset || typeof asset.name !== "string" || !/^[0-9a-f]{64}$/.test(asset.sha256 ?? "")) {
        console.error(`The pinned ${provider} setup asset is missing a name or SHA-256.`);
        process.exit(1);
    }
}

const projectVersion = /<Version>([^<]+)<\/Version>/.exec(project)?.[1];
const projectPackageId = /<PackageId>([^<]+)<\/PackageId>/.exec(project)?.[1];
const projectCommand = /<ToolCommandName>([^<]+)<\/ToolCommandName>/.exec(project)?.[1];
const lockVersion = packageLock.packages?.["pptb/setup"]?.version;
const workerVersion = pptbConfig.workers?.setup?.packageVersion;
const workerPackageId = pptbConfig.workers?.setup?.packageId;
const workerCommand = pptbConfig.workers?.setup?.command;

const versions = {
    "pptb/setup/package.json": packageJson.version,
    "pptb/setup/pptb.config.json": workerVersion,
    "Alm4Dataverse.SetupWorker.csproj": projectVersion,
    "package-lock.json": lockVersion,
};

const invalid = Object.entries(versions).filter(([, version]) => version !== packageJson.version);
if (invalid.length > 0) {
    console.error(`Version mismatch: expected ${packageJson.version}.`);
    for (const [file, version] of Object.entries(versions)) {
        console.error(`  ${file}: ${version ?? "missing"}`);
    }
    process.exit(1);
}

if (!workerPackageId || workerPackageId !== projectPackageId) {
    console.error(`Worker package mismatch: pptb.config.json has "${workerPackageId ?? "missing"}", project has "${projectPackageId ?? "missing"}".`);
    process.exit(1);
}
if (!workerCommand || workerCommand !== projectCommand) {
    console.error(`Worker command mismatch: pptb.config.json has "${workerCommand ?? "missing"}", project has "${projectCommand ?? "missing"}".`);
    process.exit(1);
}

const expectedDocsUrl = `https://alm4dataverse.github.io/alm4dataverse-toolbox/v${packageJson.version}/`;
const expectedReadmeUrl = `https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/v${packageJson.version}/pptb/setup/README.md`;
const expectedRepositoryUrl = `https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/tree/v${packageJson.version}/pptb/setup`;
const invalidDocumentationLinks = [
    ["homepage", packageJson.homepage, expectedDocsUrl],
    ["configurations.website", packageJson.configurations?.website, expectedDocsUrl],
    ["readme", packageJson.readme, expectedReadmeUrl],
    ["configurations.readmeUrl", packageJson.configurations?.readmeUrl, expectedReadmeUrl],
    ["configurations.repository", packageJson.configurations?.repository, expectedRepositoryUrl],
].filter(([, actual, expected]) => actual !== expected);
if (invalidDocumentationLinks.length > 0) {
    console.error(`Documentation links must use the URLs for version ${packageJson.version}.`);
    for (const [field, actual, expected] of invalidDocumentationLinks) {
        console.error(`  ${field}: ${actual ?? "missing"} (expected ${expected})`);
    }
    process.exit(1);
}

if (requestedTag) {
    if (!/^v\d+\.\d+\.\d+$/.test(requestedTag)) {
        console.error(`Release tag "${requestedTag}" must use v<major.minor.patch> format.`);
        process.exit(1);
    }
    if (requestedTag.slice(1) !== packageJson.version) {
        console.error(`Release tag ${requestedTag} does not match package version ${packageJson.version}.`);
        process.exit(1);
    }
}

console.log(`Release version ${packageJson.version} is consistent across npm, NuGet, pptb.config.json and targets pinned ALM4Dataverse ${pinned.version}.`);
