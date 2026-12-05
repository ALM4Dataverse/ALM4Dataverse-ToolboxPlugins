import { describe, expect, it } from "vitest";
import { commandIsAvailable, getPrerequisites } from "../src/api/requirements";

describe("getPrerequisites", () => {
    it("lists Git and GitHub CLI separately on Windows", () => {
        const items = getPrerequisites("github", "windows");

        expect(items).toMatchObject([
            { label: "Git", command: "git" },
            { label: "GitHub CLI", automatic: true },
        ]);
    });

    it("requires Git and GitHub CLI on Linux", () => {
        const items = getPrerequisites("github", "linux");

        expect(items).toMatchObject([
            { label: "Git", command: "git" },
            { label: "GitHub CLI", command: "gh" },
        ]);
    });

    it("only lists automatic Git for Azure DevOps on Windows", () => {
        const items = getPrerequisites("azdo", "windows");

        expect(items).toMatchObject([{ label: "Git", automatic: true }]);
        expect(items.some((item) => item.label === "GitHub CLI")).toBe(false);
    });

    it("requires Git but not GitHub CLI for Azure DevOps on Linux", () => {
        const items = getPrerequisites("azdo", "linux");

        expect(items).toMatchObject([{ label: "Git", command: "git" }]);
        expect(items.some((item) => item.label === "GitHub CLI")).toBe(false);
    });
});

describe("commandIsAvailable", () => {
    it("recognizes successful Git and GitHub CLI output", () => {
        expect(commandIsAvailable("git", "\u001b[32mgit version 2.56.1\u001b[0m")).toBe(true);
        expect(commandIsAvailable("gh", "gh version 2.104.0 (2026-11-16)")).toBe(true);
    });

    it("rejects missing commands and unrelated output", () => {
        expect(commandIsAvailable("git", "bash: git: command not found")).toBe(false);
        expect(commandIsAvailable("gh", "gh: not recognized as an internal or external command")).toBe(false);
        expect(commandIsAvailable("git", "gh version 2.104.0")).toBe(false);
    });
});
