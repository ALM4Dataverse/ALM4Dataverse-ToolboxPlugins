import { describe, expect, it } from "vitest";
import { describeWorkerError } from "../src/api/worker";

describe("describeWorkerError", () => {
    it("explains when a setup script does not support shared-source parameters", () => {
        expect(describeWorkerError(new Error("A parameter cannot be found that matches parameter name 'SharedRepositoryRef'."))).toContain(
            "does not support shared-source selection",
        );
    });

    it("explains when a setup release does not support prerequisite reporting", () => {
        expect(describeWorkerError(new Error("The argument 'CheckPrerequisites' does not belong to the set of valid values."))).toContain(
            "does not support prerequisite reporting",
        );
    });
});
