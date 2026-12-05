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
    it("targets a GitHub repository without a checkout folder", () => {
        const request = buildSetupRequest({
            provider: "github",
            targetKind: "repository",
            workingDirectory: "",
            repository: githubRepository,
            tenantId: "contoso.onmicrosoft.com",
            ref: "stable",
            port: 17887,
        });

        expect(request).toMatchObject({
            provider: "github",
            workingDirectory: "",
            launcherMode: "full",
            repositoryFullName: "ALM4Dataverse/ALM4Dataverse",
            tenantId: "contoso.onmicrosoft.com",
            ref: "stable",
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
            ref: "",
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

    it("passes additional tool folders to the setup worker", () => {
        const request = buildSetupRequest({
            provider: "github",
            targetKind: "repository",
            workingDirectory: "",
            repository: githubRepository,
            tenantId: "",
            ref: "",
            port: null,
            pathEntries: ["/opt/custom-tools", "/usr/local/bin"],
        });

        expect(request.pathEntries).toEqual(["/opt/custom-tools", "/usr/local/bin"]);
    });

    it("requires a target", () => {
        expect(() =>
            buildSetupRequest({
                provider: "github",
                targetKind: "repository",
                workingDirectory: "",
                repository: null,
                tenantId: "",
                ref: "",
                port: null,
            }),
        ).toThrow("Choose or enter the repository");
    });
});
