import { describe, expect, it } from "vitest";
import { initialState, setupReducer } from "../src/state/setupReducer";

describe("setupReducer tool path entries", () => {
    it("trims and drops blank entries", () => {
        const state = setupReducer(initialState, {
            type: "toolPathEntries",
            entries: ["  /opt/tools  ", "", "   ", "/usr/local/bin"],
        });

        expect(state.toolPathEntries).toEqual(["/opt/tools", "/usr/local/bin"]);
    });

    it("keeps the additional tool folders when resetting a completed setup", () => {
        const state = setupReducer(
            {
                ...initialState,
                toolPathEntries: ["/opt/tools"],
                phase: "done",
            },
            { type: "reset" },
        );

        expect(state.toolPathEntries).toEqual(["/opt/tools"]);
        expect(state.phase).toBe("prepare");
    });
});
