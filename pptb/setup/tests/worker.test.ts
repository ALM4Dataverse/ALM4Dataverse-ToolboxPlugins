import { describe, expect, it } from "vitest";
import { describeWorkerError } from "../src/api/worker";

describe("describeWorkerError", () => {
    it("explains when a setup release does not support prerequisite reporting", () => {
        expect(describeWorkerError(new Error("The argument 'CheckPrerequisites' does not belong to the set of valid values."))).toContain(
            "does not support prerequisite reporting",
        );
    });
});
