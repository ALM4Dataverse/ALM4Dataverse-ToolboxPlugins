import { describe, expect, it } from "vitest";
import {
    folderTarget,
    isSavedTargetArray,
    repositoryKey,
    repositorySummaryFromWizard,
    repositoryTarget,
    sortSavedTargets,
    toggleSavedTargetFavorite,
    upsertSavedTarget,
} from "../src/state/targets";
import type { RepositorySummary, SavedTarget } from "../src/types";

const githubRepository: RepositorySummary = {
    id: "ALM4Dataverse/ALM4Dataverse",
    name: "ALM4Dataverse/ALM4Dataverse",
    organization: null,
    project: null,
    repository: "ALM4Dataverse",
    defaultBranch: "main",
};

const azdoRepository: RepositorySummary = {
    id: "contoso/Platform/App",
    name: "contoso / Platform / App",
    organization: "contoso",
    project: "Platform",
    repository: "App",
    defaultBranch: "main",
};

describe("saved setup targets", () => {
    it("names a folder target from its last path segment", () => {
        const target = folderTarget("github", "/home/rob/Projects/contoso-app");

        expect(target).toMatchObject({
            id: "folder:github:/home/rob/projects/contoso-app",
            kind: "folder",
            provider: "github",
            label: "contoso-app",
            workingDirectory: "/home/rob/Projects/contoso-app",
            favorite: false,
        });
    });

    it("keeps GitHub and Azure DevOps repository identities separate", () => {
        expect(repositoryKey("github", githubRepository)).toBe("alm4dataverse/alm4dataverse");
        expect(repositoryKey("azdo", azdoRepository)).toBe("contoso/platform/app");

        expect(repositoryTarget("github", githubRepository).id).toBe(
            "repository:github:alm4dataverse/alm4dataverse",
        );
        expect(repositoryTarget("azdo", azdoRepository).id).toBe("repository:azdo:contoso/platform/app");
    });

    it("reconstructs both provider repository identities reported by setup", () => {
        expect(repositorySummaryFromWizard("github", "owner/new-app")).toMatchObject({
            name: "owner/new-app",
            repository: "new-app",
            organization: null,
            project: null,
        });
        expect(repositorySummaryFromWizard("azdo", "org/project/new-app")).toMatchObject({
            name: "org / project / new-app",
            repository: "new-app",
            organization: "org",
            project: "project",
        });
        expect(repositorySummaryFromWizard("azdo", "project/new-app")).toBeNull();
    });

    it("preserves a favorite when a target is used again", () => {
        const first = folderTarget("azdo", "/tmp/contoso", false);
        const favorite = toggleSavedTargetFavorite([first], first.id)[0];
        const reused = folderTarget("azdo", "/tmp/contoso", false);

        expect(favorite).toBeDefined();
        expect(upsertSavedTarget([favorite!], reused)[0]?.favorite).toBe(true);
    });

    it("sorts favorites before recent setups", () => {
        const older: SavedTarget = { ...folderTarget("github", "/tmp/older"), lastUsedAt: "2026-01-01T00:00:00.000Z" };
        const newer: SavedTarget = { ...folderTarget("github", "/tmp/newer"), lastUsedAt: "2026-01-03T00:00:00.000Z" };
        const favorite: SavedTarget = {
            ...folderTarget("azdo", "/tmp/favorite"),
            favorite: true,
            lastUsedAt: "2026-01-02T00:00:00.000Z",
        };

        expect(sortSavedTargets([older, newer, favorite]).map((target) => target.label)).toEqual([
            "favorite",
            "newer",
            "older",
        ]);
    });

    it("rejects malformed persisted targets", () => {
        expect(isSavedTargetArray([folderTarget("github", "/tmp/app")])).toBe(true);
        expect(isSavedTargetArray([{ kind: "repository" }])).toBe(false);
        expect(isSavedTargetArray("not-an-array")).toBe(false);
    });
});
