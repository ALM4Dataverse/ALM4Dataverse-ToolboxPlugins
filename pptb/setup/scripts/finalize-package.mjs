// npm shrinkwrap refuses to run inside a workspace. Create a standalone package
// description in a temporary folder, resolve its lockfile there, and copy the
// resulting npm-shrinkwrap.json back so `npm publish` is reproducible.
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const packageDirectory = process.cwd();
const packageJson = JSON.parse(readFileSync(join(packageDirectory, "package.json"), "utf8"));
const temporaryDirectory = mkdtempSync(join(tmpdir(), "alm4d-finalize-"));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

try {
    const standalone = {
        name: packageJson.name,
        version: packageJson.version,
        private: true,
        dependencies: packageJson.dependencies ?? {},
    };
    writeFileSync(join(temporaryDirectory, "package.json"), JSON.stringify(standalone, null, 2));

    execFileSync(npm, ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"], {
        cwd: temporaryDirectory,
        stdio: "inherit",
    });
    execFileSync(npm, ["shrinkwrap"], {
        cwd: temporaryDirectory,
        stdio: "inherit",
    });
    cpSync(join(temporaryDirectory, "npm-shrinkwrap.json"), join(packageDirectory, "npm-shrinkwrap.json"));
} finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
}
