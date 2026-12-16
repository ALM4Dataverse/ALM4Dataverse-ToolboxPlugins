import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const repositoryRoot = process.cwd();
const requestedVersion = (process.argv[2] ?? "").trim().replace(/^v/, "");

if (!/^\d+\.\d+\.\d+$/.test(requestedVersion)) {
    console.error("Usage: npm run release:prepare -- <major.minor.patch>");
    console.error("Prereleases are not published to the marketplace 'latest' tag.");
    process.exit(1);
}

function readJson(relativePath) {
    return JSON.parse(readFileSync(join(repositoryRoot, relativePath), "utf8"));
}

function writeJson(relativePath, value) {
    writeFileSync(join(repositoryRoot, relativePath), `${JSON.stringify(value, null, 4)}\n`);
}

const packagePath = "pptb/setup/package.json";
const configPath = "pptb/setup/pptb.config.json";
const projectPath = "pptb/setup/worker/Alm4Dataverse.SetupWorker/Alm4Dataverse.SetupWorker.csproj";
const lockPath = "package-lock.json";

const docsUrl = `https://alm4dataverse.github.io/alm4dataverse-toolbox/v${requestedVersion}/`;
const readmeUrl = `https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/v${requestedVersion}/pptb/setup/README.md`;

const packageJson = readJson(packagePath);
packageJson.version = requestedVersion;
packageJson.homepage = docsUrl;
packageJson.readme = readmeUrl;
packageJson.configurations.website = docsUrl;
packageJson.configurations.repository = `https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/tree/v${requestedVersion}/pptb/setup`;
packageJson.configurations.readmeUrl = readmeUrl;
writeJson(packagePath, packageJson);

const pptbConfig = readJson(configPath);
pptbConfig.workers.setup.packageVersion = requestedVersion;
writeJson(configPath, pptbConfig);

const project = readFileSync(join(repositoryRoot, projectPath), "utf8");
if (!/<Version>[^<]+<\/Version>/.test(project)) {
    throw new Error(`No <Version> element found in ${projectPath}.`);
}
writeFileSync(join(repositoryRoot, projectPath), project.replace(/<Version>[^<]+<\/Version>/, `<Version>${requestedVersion}</Version>`));

const lock = readJson(lockPath);
if (!lock.packages?.["pptb/setup"]) {
    throw new Error("The package-lock.json file does not contain the pptb/setup workspace.");
}
lock.packages["pptb/setup"].version = requestedVersion;
writeJson(lockPath, lock);

console.log(`Set ALM4Dataverse Setup to ${requestedVersion}.`);
console.log("Next: run npm install, review the changes, commit them, then create and push the v" + requestedVersion + " tag.");
