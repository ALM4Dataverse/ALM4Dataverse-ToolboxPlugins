import type { LaunchAction, Provider, RepositorySummary, SetupStartRequest, TargetKind } from "../types";
import { validatePort, validateTenantId } from "./setupCommand";

export interface SetupDraft {
    provider: Provider;
    targetKind: TargetKind;
    workingDirectory: string;
    repository: RepositorySummary | null;
    tenantId: string;
    port: number | null;
    setupScriptPath?: string;
}

export function buildSetupRequest(draft: SetupDraft, action: LaunchAction = "setup"): SetupStartRequest {
    const targetKind = draft.targetKind;
    if (
        action === "dashboard" &&
        (targetKind === "newRepository" || targetKind === "createSharedRepository" || targetKind === "updateSharedRepository")
    ) {
        throw new Error("Choose an existing folder or repository to open the dashboard.");
    }

    const workingDirectory = targetKind === "folder" ? draft.workingDirectory.trim() : "";
    if (targetKind === "folder" && !workingDirectory) {
        throw new Error("Choose the folder where setup should run.");
    }

    const repository = draft.repository;
    if (targetKind === "repository" && !repository) {
        throw new Error("Choose or enter the repository setup should target.");
    }

    const request: SetupStartRequest = {
        provider: draft.provider,
        workingDirectory,
        launcherMode: "full",
    };
    if (targetKind === "newRepository" && action === "setup") {
        request.newRepository = true;
    }
    if (targetKind === "createSharedRepository" && action === "setup") {
        request.createSharedRepositoryOnly = true;
    }
    if (targetKind === "updateSharedRepository" && action === "setup") {
        request.sharedRepositoryOnly = true;
    }
    if (action === "dashboard") {
        request.dashboard = true;
    }

    const tenantId = validateTenantId(draft.tenantId);
    if (tenantId) {
        request.tenantId = tenantId;
    }
    const port = validatePort(draft.port);
    if (port !== undefined) {
        request.port = port;
    }
    if (draft.setupScriptPath) {
        request.setupScriptPath = draft.setupScriptPath;
    }

    if (targetKind === "repository" && repository) {
        if (draft.provider === "github") {
            request.repositoryFullName = repository.name;
        } else {
            if (!repository.organization || !repository.project || !repository.repository) {
                throw new Error("Azure DevOps targets require an organization, project and repository.");
            }
            request.organization = repository.organization;
            request.project = repository.project;
            request.repositoryName = repository.repository;
        }
    }

    return request;
}
