export type Provider = "github" | "azdo";

export type LaunchAction = "setup" | "dashboard";

export type Phase = "prepare" | "starting" | "setup" | "done" | "error";

export type TargetKind = "folder" | "repository" | "newRepository";

export type SavedTargetKind = "folder" | "repository";

export type LauncherMode = "full" | "signin";

export interface RepositorySummary {
    id: string;
    name: string;
    organization: string | null;
    project: string | null;
    repository: string;
    defaultBranch: string | null;
    webUrl?: string | null;
}

export interface LauncherOperationResult {
    schemaVersion: number;
    product: string;
    operation: "SignIn" | "ListRepositories";
    provider: Provider;
    signedIn: boolean;
    account: string | null;
    repositories: RepositorySummary[];
    error: string | null;
}

export interface SetupPrerequisite {
    id: string;
    name: string;
    command: string;
    present: boolean;
    setupWillInstall: boolean;
}

export interface SetupPrerequisiteCheck {
    schemaVersion: 1;
    product: "ALM4Dataverse";
    operation: "CheckPrerequisites";
    provider: Provider;
    setupVersion: string;
    setupReleaseTag: string;
    prerequisites: SetupPrerequisite[];
}

export interface SavedTarget {
    id: string;
    kind: SavedTargetKind;
    provider: Provider;
    label: string;
    workingDirectory?: string;
    repository?: RepositorySummary;
    favorite: boolean;
    lastUsedAt: string;
}

export type BrowserAccess = "Local" | "CloudShell" | "DevContainer";

export type Theme = "light" | "dark";

export interface ReleaseInfo {
    version: string;
    tag: string;
    provider: Provider;
    assetName: string;
    assetUrl: string;
    sha256: string;
    publishedAt: string | null;
}

export interface ReleaseOption {
    version: string;
    tag: string;
    isPrerelease: boolean;
    publishedAt: string | null;
    kind: "release" | "branch" | "tag";
}

export interface SharedSourceConfiguration {
    exists: boolean;
    provider: string | null;
    repository: string | null;
    ref: string | null;
    targetOrganization?: string | null;
    targetProject?: string | null;
}

export interface SetupStartRequest {
    provider: Provider;
    workingDirectory: string;
    tenantId?: string;
    preferredUsername?: string;
    switchAccount?: boolean;
    ref?: string;
    port?: number;
    releaseTag?: string;
    sharedRepository?: string;
    sharedRepositoryRef?: string;
    sharedRepositoryProvider?: Provider;
    newRepository?: boolean;
    /** Development-only local setup script; when set, the worker skips the release download. */
    setupScriptPath?: string;
    launcherMode?: LauncherMode;
    /** GitHub only. Supplying this with full setup targets an existing repository. */
    repositoryFullName?: string;
    /** Azure DevOps only. Supplying all three with full setup targets an existing repository. */
    organization?: string;
    project?: string;
    repositoryName?: string;
    dashboard?: boolean;
}

export interface SetupStartResult {
    pid: number;
    url: string;
    provider: Provider;
    setupVersion: string;
    scriptPath: string;
    workingDirectory: string;
}

export interface SetupResult {
    repositoryUrl: string | null;
    provider: Provider | null;
    applied: boolean | null;
    summary: string | null;
}

export interface Handshake {
    schemaVersion: 1;
    product: "ALM4Dataverse";
    provider: Provider;
    setupVersion: string;
    sharedRef: string;
    browserAccess: BrowserAccess;
    url: string;
    token: string;
    port: number;
    pid: number;
    workingDirectory: string;
    applicationRepository: string | null;
    startedAt: string;
    updatedAt: string;
    finished: boolean;
    cancelled: boolean;
    error: string | null;
    result: SetupResult | null;
}

export interface SetupStatus {
    running: boolean;
    exitCode: number | null;
    url: string | null;
    workingDirectory: string | null;
    setupVersion: string | null;
    provider: Provider | null;
    scriptPath: string | null;
    launcherMode: "Full" | "SignIn" | "ListRepositories" | null;
    launcherResult: LauncherOperationResult | null;
    lastError: string | null;
    output: string[];
    handshake: Handshake | null;
}
