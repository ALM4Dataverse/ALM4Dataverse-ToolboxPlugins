import { describe, expect, it } from "vitest";
import { getPrerequisites } from "../src/api/requirements";

describe("getPrerequisites", () => {
    it("requires Git but downloads the GitHub CLI automatically on Windows", () => {
        const items = getPrerequisites("github", "windows");
        const git = items.find((item) => item.text === "Git must be installed and on PATH.");
        const gh = items.find((item) => item.text.includes("GitHub CLI"));

        expect(git?.automatic).toBeUndefined();
        expect(gh?.automatic).toBe(true);
    });

    it("requires Git and GitHub CLI on Linux", () => {
        const items = getPrerequisites("github", "linux");
        const git = items.find((item) => item.text.includes("Git and the GitHub CLI"));

        expect(git?.automatic).toBeFalsy();
        expect(git?.text).toContain("PATH");
    });

    it("only mentions Git for Azure DevOps on Windows", () => {
        const items = getPrerequisites("azdo", "windows");
        const git = items.find((item) => item.text.includes("Git"));

        expect(git?.text).toBe("Git is downloaded automatically if it is missing.");
        expect(items.some((item) => item.text.includes("GitHub CLI"))).toBe(false);
    });

    it("requires Git but not GitHub CLI for Azure DevOps on Linux", () => {
        const items = getPrerequisites("azdo", "linux");

        expect(items.find((item) => item.text.includes("Git"))?.text).toBe("Git must be installed and on PATH.");
        expect(items.some((item) => item.text.includes("GitHub CLI"))).toBe(false);
    });

    it("always reports that setup downloads its PowerShell modules", () => {
        const item = getPrerequisites("github", "windows").find((entry) => entry.text.includes("PowerShell modules"));

        expect(item?.automatic).toBe(true);
    });
});
