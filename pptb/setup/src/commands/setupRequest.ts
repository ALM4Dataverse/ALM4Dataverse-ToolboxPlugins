import type { LaunchAction, Provider, RepositorySummary, SetupStartRequest, TargetKind } from "../types";
import { validatePort, validateRef, validateSharedRepository, validateTenantId } from "./setupCommand";

export interface SetupDraft {
    provider: Provider;
    sharedSourceProvider?: Provider;
    targetKind: TargetKind;
    workingDirectory: string;
    repository: RepositorySummary | null;
    tenantId: string;
    ref: string;
    port: number | null;
    sharedRepository?: string;
    sharedRepositoryRef?: string;
    releaseTag?: string;
    setupScriptPath?: string;
}

export function buildSetupRequest(draft: SetupDraft, action: LaunchAction = "setup"): SetupStartRequest {
    const targetKind = draft.targetKind;
    if (action === "dashboard" && targetKind === "newRepository") {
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
    const sharedSourceProvider = draft.sharedSourceProvider ?? "github";
    if (draft.provider === "github" && sharedSourceProvider !== "github") {
        throw new Error("GitHub setup requires a GitHub shared source repository.");
    }

    const request: SetupStartRequest = {
        provider: draft.provider,
        workingDirectory,
        launcherMode: "full",
    };
    if (targetKind === "newRepository" && action === "setup") {
        request.newRepository = true;
    }
    if (action === "dashboard") {
        request.dashboard = true;
    }

    const tenantId = validateTenantId(draft.tenantId);
    if (tenantId) {
        request.tenantId = tenantId;
    }
    const ref = validateRef(draft.ref);
    if (ref) {
        request.ref = ref;
    }
    const sharedRepository = validateSharedRepository(sharedSourceProvider, draft.sharedRepository ?? "");
    if (sharedRepository) {
        request.sharedRepository = sharedRepository;
        request.sharedRepositoryProvider = sharedSourceProvider;
    }
    const sharedRepositoryRef = validateRef(draft.sharedRepositoryRef ?? "");
    if (sharedRepositoryRef && !sharedRepository) {
        throw new Error("Enter a shared source repository before setting its ref.");
    }
    if (sharedRepositoryRef) {
        request.sharedRepositoryRef = sharedRepositoryRef;
    }
    const port = validatePort(draft.port);
    if (port !== undefined) {
        request.port = port;
    }
    if (draft.setupScriptPath) {
        request.setupScriptPath = draft.setupScriptPath;
    }
    if (draft.releaseTag) {
        request.releaseTag = draft.releaseTag;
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
