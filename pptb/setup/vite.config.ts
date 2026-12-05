import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { workerBridgePlugin } from "./dev/viteWorkerBridge";

export default defineConfig({
    base: "./",
    plugins: [react(), workerBridgePlugin()],
    build: {
        outDir: "dist",
        emptyOutDir: true,
        sourcemap: true,
    },
    test: {
        environment: "jsdom",
        globals: true,
        setupFiles: ["./tests/setup.ts"],
        include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
        restoreMocks: true,
    },
});
