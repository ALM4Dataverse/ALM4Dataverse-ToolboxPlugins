import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(readFileSync(join(packageDirectory, "package.json"), "utf8"));
const dist = join(packageDirectory, "dist");

const required = [join(dist, packageJson.main ?? "index.html")];
if (packageJson.icon) {
    required.push(join(dist, packageJson.icon));
}

const errors = [];
for (const path of required) {
    if (!existsSync(path)) {
        errors.push(`Missing built file: ${path}`);
    }
}

const index = join(dist, packageJson.main ?? "index.html");
if (existsSync(index) && !readFileSync(index, "utf8").includes('<div id="root">')) {
    errors.push(`${index} does not contain the tool root element.`);
}

if (errors.length > 0) {
    for (const error of errors) {
        console.error(error);
    }
    process.exit(1);
}

console.log(`Verified ${required.length} packaged entry points and assets.`);
