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
                sharedSourceProvider: "github",
                targetKind: "repository",
                workingDirectory: "",
                repository: githubRepository,
                tenantId: "",
                ref: "",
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
            sharedSourceProvider: "github",
            targetKind: "repository",
            workingDirectory: "",
            repository: githubRepository,
            tenantId: "contoso.onmicrosoft.com",
            ref: "stable",
            port: 17887,
            sharedRepository: "fork/automation",
            sharedRepositoryRef: "v1.2.3",
        });

        expect(request).toMatchObject({
            provider: "github",
            workingDirectory: "",
            launcherMode: "full",
            repositoryFullName: "ALM4Dataverse/ALM4Dataverse",
            tenantId: "contoso.onmicrosoft.com",
            ref: "stable",
            port: 17887,
            sharedRepository: "fork/automation",
            sharedRepositoryRef: "v1.2.3",
        });
        expect(request.organization).toBeUndefined();
        expect(request.project).toBeUndefined();
        expect(request.repositoryName).toBeUndefined();
    });

    it("targets an Azure DevOps repository with its organization and project", () => {
        const request = buildSetupRequest({
            provider: "azdo",
            sharedSourceProvider: "azdo",
            targetKind: "repository",
            workingDirectory: "",
            repository: azdoRepository,
            tenantId: "",
            ref: "",
            port: null,
            sharedRepository: "ALM4Dataverse",
            sharedRepositoryRef: "stable",
        });

        expect(request).toMatchObject({
            provider: "azdo",
            workingDirectory: "",
            organization: "contoso",
            project: "Platform",
            repositoryName: "App",
            sharedRepository: "ALM4Dataverse",
            sharedRepositoryRef: "stable",
        });
        expect(request.repositoryFullName).toBeUndefined();
    });

    it("validates the shared source repository for GitHub", () => {
        expect(() =>
            buildSetupRequest({
                provider: "github",
                sharedSourceProvider: "github",
                targetKind: "folder",
                workingDirectory: "/tmp/alm4d-app",
                repository: null,
                tenantId: "",
                ref: "",
                port: null,
                sharedRepository: "not-an-owner-repository",
            }),
        ).toThrow("owner/repository");
    });

    it("requires a shared repository when a shared ref is supplied", () => {
        expect(() =>
            buildSetupRequest({
                provider: "github",
                sharedSourceProvider: "github",
                targetKind: "folder",
                workingDirectory: "/tmp/alm4d-app",
                repository: null,
                tenantId: "",
                ref: "",
                port: null,
                sharedRepositoryRef: "stable",
            }),
        ).toThrow("Enter a shared source repository");
    });

    it("keeps a local folder target as a working folder", () => {
        const request = buildSetupRequest({
            provider: "github",
            sharedSourceProvider: "github",
            targetKind: "folder",
            workingDirectory: "/tmp/alm4d-app",
            repository: null,
            tenantId: "",
            ref: "",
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
                sharedSourceProvider: "github",
                targetKind: "repository",
                workingDirectory: "",
                repository: null,
                tenantId: "",
                ref: "",
                port: null,
            }),
        ).toThrow("Choose or enter the repository");
    });

    it("starts a new repository target without an existing working directory or repository", () => {
        const request = buildSetupRequest({
            provider: "azdo",
            sharedSourceProvider: "github",
            targetKind: "newRepository",
            workingDirectory: "",
            repository: null,
            tenantId: "",
            ref: "",
            port: null,
            sharedRepository: "ALM4Dataverse/ALM4Dataverse",
            sharedRepositoryRef: "stable",
        });

        expect(request).toMatchObject({
            provider: "azdo",
            workingDirectory: "",
            newRepository: true,
            sharedRepository: "ALM4Dataverse/ALM4Dataverse",
            sharedRepositoryProvider: "github",
        });
        expect(request.repositoryFullName).toBeUndefined();
        expect(request.organization).toBeUndefined();
    });

    it("rejects opening the dashboard from a new-repository target", () => {
        expect(() =>
            buildSetupRequest(
                {
                    provider: "github",
                    sharedSourceProvider: "github",
                    targetKind: "newRepository",
                    workingDirectory: "",
                    repository: null,
                    tenantId: "",
                    ref: "",
                    port: null,
                },
                "dashboard",
            ),
        ).toThrow("Choose an existing folder or repository to open the dashboard");

    });

    it("requires GitHub setup to use a GitHub shared source", () => {
        expect(() =>
            buildSetupRequest({
                provider: "github",
                sharedSourceProvider: "azdo",
                targetKind: "folder",
                workingDirectory: "/tmp/alm4d-app",
                repository: null,
                tenantId: "",
                ref: "",
                port: null,
                sharedRepository: "ALM4Dataverse",
            }),
        ).toThrow("GitHub setup requires a GitHub shared source repository");
    });
});
