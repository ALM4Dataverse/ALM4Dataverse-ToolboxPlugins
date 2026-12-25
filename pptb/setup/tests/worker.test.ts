import { describe, expect, it } from "vitest";
import type { Host, HostWorkerSession } from "../src/api/pptb";
import { createSetupWorker, describeWorkerError } from "../src/api/worker";

describe("describeWorkerError", () => {
    it("explains when a setup release does not support prerequisite reporting", () => {
        expect(describeWorkerError(new Error("The argument 'CheckPrerequisites' does not belong to the set of valid values."))).toContain(
            "does not support prerequisite reporting",
        );
    });

    it("explains when a setup release does not support shared repository modes", () => {
        expect(describeWorkerError(new Error("A parameter cannot be found that matches parameter name 'CreateSharedRepositoryOnly'."))).toContain(
            "does not support creating or updating a shared repository",
        );
        expect(describeWorkerError(new Error("A parameter cannot be found that matches parameter name 'SharedRepositoryOnly'."))).toContain(
            "does not support creating or updating a shared repository",
        );
    });
});

describe("createSetupWorker", () => {
    it("sends an empty params object for setup/status so the host accepts the JSON-RPC frame", async () => {
        const calls: Array<{ method: string; params: unknown }> = [];
        const session = {
            ready: Promise.resolve(),
            request: async (method: string, params?: unknown) => {
                calls.push({ method, params });
                return { running: false };
            },
            notify: async () => undefined,
            stop: async () => undefined,
            dispose: async () => undefined,
        } as unknown as HostWorkerSession;
        const host = {
            connectWorker: async () => session,
        } as unknown as Host;

        const worker = await createSetupWorker(host, () => undefined);
        try {
            await worker.status();
        } finally {
            await worker.dispose();
        }

        expect(calls).toEqual([{ method: "setup/status", params: {} }]);
    });
});
