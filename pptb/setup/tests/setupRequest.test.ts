import { describe, expect, it } from "vitest";
import { buildSetupRequest } from "../src/commands/setupRequest";
import type { RepositorySummary } from "../src/types";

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
    defaultBranch: "refs/heads/main",
};

describe("buildSetupRequest", () => {
    it("requests the dashboard mode", () => {
        const request = buildSetupRequest(
            {
                provider: "github",
                targetKind: "repository",
                workingDirectory: "",
                repository: githubRepository,
                tenantId: "",
                port: null,
            },
            "dashboard",
        );

        expect(request.dashboard).toBe(true);
        expect(request.repositoryFullName).toBe("ALM4Dataverse/ALM4Dataverse");
    });

    it("targets a GitHub repository without a checkout folder", () => {
        const request = buildSetupRequest({
            provider: "github",
            targetKind: "repository",
            workingDirectory: "",
            repository: githubRepository,
            tenantId: "contoso.onmicrosoft.com",
            port: 17887,
        });

        expect(request).toMatchObject({
            provider: "github",
            workingDirectory: "",
            launcherMode: "full",
            repositoryFullName: "ALM4Dataverse/ALM4Dataverse",
            tenantId: "contoso.onmicrosoft.com",
            port: 17887,
        });
        expect(request.organization).toBeUndefined();
        expect(request.project).toBeUndefined();
        expect(request.repositoryName).toBeUndefined();
    });

    it("targets an Azure DevOps repository with its organization and project", () => {
        const request = buildSetupRequest({
            provider: "azdo",
            targetKind: "repository",
            workingDirectory: "",
            repository: azdoRepository,
            tenantId: "",
            port: null,
        });

        expect(request).toMatchObject({
            provider: "azdo",
            workingDirectory: "",
            organization: "contoso",
            project: "Platform",
            repositoryName: "App",
        });
        expect(request.repositoryFullName).toBeUndefined();
    });

    it("keeps a local folder target as a working folder", () => {
        const request = buildSetupRequest({
            provider: "github",
            targetKind: "folder",
            workingDirectory: "/tmp/alm4d-app",
            repository: null,
            tenantId: "",
            port: null,
        });

        expect(request).toMatchObject({
            provider: "github",
            workingDirectory: "/tmp/alm4d-app",
        });
        expect(request.repositoryFullName).toBeUndefined();
        expect(request.organization).toBeUndefined();
    });

    it("requires a target", () => {
        expect(() =>
            buildSetupRequest({
                provider: "github",
                targetKind: "repository",
                workingDirectory: "",
                repository: null,
                tenantId: "",
                port: null,
            }),
        ).toThrow("Choose or enter the repository");
    });

    it("starts a new repository target without an existing working directory or repository", () => {
        const request = buildSetupRequest({
            provider: "azdo",
            targetKind: "newRepository",
            workingDirectory: "",
            repository: null,
            tenantId: "",
            port: null,
        });

        expect(request).toMatchObject({
            provider: "azdo",
            workingDirectory: "",
            newRepository: true,
        });
        expect(request.repositoryFullName).toBeUndefined();
        expect(request.organization).toBeUndefined();
    });

    it("rejects opening the dashboard from a new-repository target", () => {
        expect(() =>
            buildSetupRequest(
                {
                    provider: "github",
                    targetKind: "newRepository",
                    workingDirectory: "",
                    repository: null,
                    tenantId: "",
                    port: null,
                },
                "dashboard",
            ),
        ).toThrow("Choose an existing folder or repository to open the dashboard");
    });

    it.each([
        ["createSharedRepository", "createSharedRepositoryOnly"],
        ["updateSharedRepository", "sharedRepositoryOnly"],
    ] as const)("starts %s without an application repository", (targetKind, flag) => {
        const request = buildSetupRequest({
            provider: "azdo",
            targetKind,
            workingDirectory: "",
            repository: null,
            tenantId: "",
            port: null,
        });

        expect(request[flag]).toBe(true);
        expect(request.newRepository).toBeUndefined();
        expect(request.repositoryFullName).toBeUndefined();
        expect(request.organization).toBeUndefined();
        expect(request.workingDirectory).toBe("");
    });

    it.each(["createSharedRepository", "updateSharedRepository"] as const)("rejects opening the dashboard from %s", (targetKind) => {
        expect(() =>
            buildSetupRequest(
                {
                    provider: "github",
                    targetKind,
                    workingDirectory: "",
                    repository: null,
                    tenantId: "",
                    port: null,
                },
                "dashboard",
            ),
        ).toThrow("Choose an existing folder or repository to open the dashboard");
    });
});
