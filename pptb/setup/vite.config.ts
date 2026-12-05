import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { workerBridgePlugin } from "./dev/viteWorkerBridge";

function fixHtmlForPptb(): Plugin {
    return {
        name: "alm4d-fix-html-for-pptb",
        apply: "build",
        enforce: "post",
        transformIndexHtml(html) {
            html = html.replace(/\s*type="module"/g, "");
            html = html.replace(/\s*crossorigin(?:="[^"]*")?/g, "");

            const scripts: string[] = [];
            html = html.replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>/gi, (script) => {
                scripts.push(script);
                return "";
            });

            if (scripts.length > 0) {
                html = html.replace("</body>", `\n  ${scripts.join("\n  ")}\n</body>`);
            }
            return html;
        },
    };
}

export default defineConfig({
    base: "./",
    plugins: [react(), fixHtmlForPptb(), workerBridgePlugin()],
    build: {
        outDir: "dist",
        emptyOutDir: true,
        sourcemap: true,
        rollupOptions: {
            output: {
                format: "iife",
            },
        },
    },
    test: {
        environment: "jsdom",
        globals: true,
        setupFiles: ["./tests/setup.ts"],
        include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
        restoreMocks: true,
    },
});
