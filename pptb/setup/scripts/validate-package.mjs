import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { validatePackageJson, validatePPTBConfig } = require("@pptb/validate");

const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skipUrlChecks = process.argv.includes("--offline") || process.argv.includes("--skip-url-checks");
const packageJson = JSON.parse(readFileSync(join(packageDirectory, "package.json"), "utf8"));
const configPath = join(packageDirectory, "pptb.config.json");
const config = JSON.parse(readFileSync(configPath, "utf8"));

function print(name, result) {
    console.log(`\n${name}`);
    for (const error of result.errors) {
        console.error(`  ERROR ${error}`);
    }
    for (const warning of result.warnings) {
        console.warn(`  WARN  ${warning}`);
    }
    if (result.errors.length === 0 && result.warnings.length === 0) {
        console.log("  All checks passed.");
    }
}

const packageResult = await validatePackageJson(packageJson, { skipUrlChecks });
print("package.json", packageResult);
const configResult = validatePPTBConfig(config, packageJson);
print("pptb.config.json", configResult);

if (!packageResult.valid || !configResult.valid) {
    process.exit(1);
}
