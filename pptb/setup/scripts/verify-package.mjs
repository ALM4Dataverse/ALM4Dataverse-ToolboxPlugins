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
if (existsSync(index)) {
    const html = readFileSync(index, "utf8");
    if (!html.includes('<div id="root">')) {
        errors.push(`${index} does not contain the tool root element.`);
    }
    if (/<script\b[^>]*\btype=["']module["']/i.test(html)) {
        errors.push(`${index} must not load an ES module script; PPTB requires an IIFE bundle.`);
    }
    if (/\bcrossorigin\b/i.test(html)) {
        errors.push(`${index} must not use crossorigin attributes; PPTB loads the bundle from its own webview.`);
    }
    const bodyStart = html.search(/<body\b/i);
    const bodyEnd = html.search(/<\/body>/i);
    const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*><\/script>/gi)];
    if (scripts.length === 0) {
        errors.push(`${index} must load a built script bundle.`);
    }
    for (const script of scripts) {
        if (bodyStart < 0 || bodyEnd < 0 || script.index === undefined || script.index < bodyStart || script.index > bodyEnd) {
            errors.push(`${index} must place its script bundle inside the document body.`);
            break;
        }
    }
}

if (errors.length > 0) {
    for (const error of errors) {
        console.error(error);
    }
    process.exit(1);
}

console.log(`Verified ${required.length} packaged entry points and assets.`);
