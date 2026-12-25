import { useEffect, useState } from "react";
import { isMacOs } from "../api/platform";
import { ProviderChoice } from "../components/ProviderChoice";
import {
    AlertIcon,
    AzureDevOpsIcon,
    CheckIcon,
    FolderIcon,
    GitHubIcon,
    GlobeIcon,
    PlayIcon,
    RefreshIcon,
    SearchIcon,
    ShieldIcon,
    StarIcon,
    TrashIcon,
} from "../components/Icons";
import { PINNED_RELEASE } from "../api/pinnedRelease";
import type { Provider, SavedTarget, TargetKind } from "../types";
import type { SetupController } from "../state/useSetupController";
import { providerLabel, repositoryDetail, repositoryLabel, savedTargetDescription } from "../state/targets";

export interface PrepareViewProps {
    controller: SetupController;
}

export function PrepareView({ controller }: PrepareViewProps) {
    const { state } = controller;
    const [repositorySearch, setRepositorySearch] = useState("");
    const [manualError, setManualError] = useState<string | null>(null);
    const [manualFullName, setManualFullName] = useState("");
    const [manualOrganization, setManualOrganization] = useState("");
    const [manualProject, setManualProject] = useState("");
    const [manualRepositoryName, setManualRepositoryName] = useState("");
    const macOs = isMacOs();

    const isRepositoryTarget = state.targetKind === "repository";
    const isSharedRepositoryOnly = state.targetKind === "createSharedRepository" || state.targetKind === "updateSharedRepository";
    const repositories = state.repositoryList?.repositories ?? [];
    const filteredRepositories = repositories.filter((repository) => {
        const query = repositorySearch.trim().toLowerCase();
        if (!query) {
            return true;
        }
        return [repository.name, repository.repository, repository.organization, repository.project]
            .filter(Boolean)
            .some((value) => value!.toLowerCase().includes(query));
    });
    const selectedRepository = state.selectedRepository;
    const signedIn = state.repositoryList?.signedIn === true;
    const account =
        state.repositoryList?.account ??
        (state.signInAccountProvider === state.provider ? state.signInAccount : null);
    const canStart =
        controller.host.isDesktop &&
        !macOs &&
        !state.isStarting &&
        (state.targetKind === "folder"
            ? Boolean(state.workingDirectory)
            : state.targetKind === "newRepository" || isSharedRepositoryOnly || Boolean(selectedRepository));
    const canOpenDashboard = canStart && state.targetKind !== "newRepository" && !isSharedRepositoryOnly;
    const unmetPrerequisites =
        state.prerequisiteCheck?.prerequisites.filter((item) => !item.present && !item.setupWillInstall) ?? [];

    useEffect(() => {
        if (
            isRepositoryTarget &&
            controller.workerAuthorized &&
            !state.repositoryListLoading &&
            (!state.repositoryList || state.repositoryList.provider !== state.provider) &&
            !state.repositoryListError
        ) {
            void controller.loadRepositories();
        }
    }, [
        controller.loadRepositories,
        controller.workerAuthorized,
        isRepositoryTarget,
        state.provider,
        state.repositoryList,
        state.repositoryListError,
        state.repositoryListLoading,
    ]);

    useEffect(() => {
        setRepositorySearch("");
        setManualError(null);
    }, [state.provider]);

    const launch = (target: SavedTarget) => {
        void controller.launchTarget(target);
    };

    const chooseManualRepository = (provider: Provider) => {
        setManualError(null);
        if (provider === "github") {
            const fullName = manualFullName.trim();
            if (!/^[^/\s]+\/[^/\s]+$/.test(fullName)) {
                setManualError("Enter the repository as owner/repository.");
                return;
            }
            const [owner = "", repository = ""] = fullName.split("/", 2);
            controller.setRepository({
                id: fullName,
                name: fullName,
                organization: null,
                project: null,
                repository: repository || owner,
                defaultBranch: null,
            });
            return;
        }

        const organization = manualOrganization.trim();
        const project = manualProject.trim();
        const repository = manualRepositoryName.trim();
        if (!organization || !project || !repository) {
            setManualError("Enter the Azure DevOps organization, project and repository.");
            return;
        }
        controller.setRepository({
            id: `${organization}/${project}/${repository}`,
            name: `${organization} / ${project} / ${repository}`,
            organization,
            project,
            repository,
            defaultBranch: null,
        });
    };

    const targetKindButton = (kind: TargetKind, label: string, description: string, Icon: typeof FolderIcon) => (
        <button
            type="button"
            role="tab"
            aria-selected={state.targetKind === kind}
            className={`target-tab${state.targetKind === kind ? " selected" : ""}`}
            onClick={() => controller.setTargetKind(kind)}
        >
            <Icon size={15} />
            <span className="target-tab-copy">
                <span className="target-tab-title">{label}</span>
                <span className="target-tab-description">{description}</span>
            </span>
        </button>
    );

    return (
        <section className="view prepare-view" aria-label="ALM4Dataverse setup">
            {controller.workerAuthorizationWarning ? (
                <div className="notice warning compact-inline" role="alert">
                    <AlertIcon size={14} />
                    <span>{controller.workerAuthorizationWarning}</span>
                </div>
            ) : null}
            <div className="notice warning setup-safety">
                <AlertIcon />
                <div>
                    <strong>What these actions can do</strong>
                    <p>
                        Setup can create repositories, app registrations, secrets, environments and commits, and add
                        application users to Dataverse. The dashboard can trigger confirmed EXPORT/IMPORT runs and approve
                        pending deployments. Review each confirmation before continuing.
                    </p>
                </div>
            </div>

            {state.savedTargets.length > 0 ? (
                <section className="saved-section" aria-labelledby="saved-title">
                    <div className="section-heading">
                        <div>
                            <h2 id="saved-title">Saved setups</h2>
                            <p className="muted">Open a setup to launch it immediately with its saved provider and target.</p>
                        </div>
                    </div>
                    <div className="saved-grid">
                        {state.savedTargets.map((target) => {
                            const ProviderIcon = target.provider === "github" ? GitHubIcon : AzureDevOpsIcon;
                            return (
                                <article key={target.id} className="saved-card">
                                    <div className="saved-card-main">
                                        <span className={`saved-provider-icon ${target.provider}`}>
                                            <ProviderIcon size={18} />
                                        </span>
                                        <span className="saved-copy">
                                            <span className="saved-title">{target.label}</span>
                                            <span className="saved-target">{savedTargetDescription(target)}</span>
                                        </span>
                                    </div>
                                    <div className="saved-actions">
                                        <button
                                            type="button"
                                            className={`icon-button small${target.favorite ? " favorite" : ""}`}
                                            title={target.favorite ? "Remove from favorites" : "Add to favorites"}
                                            aria-label={target.favorite ? "Remove from favorites" : "Add to favorites"}
                                            onClick={() => void controller.toggleFavorite(target.id)}
                                        >
                                            <StarIcon size={15} filled={target.favorite} />
                                        </button>
                                        <button
                                            type="button"
                                            className="icon-button small"
                                            title="Remove saved setup"
                                            aria-label="Remove saved setup"
                                            onClick={() => void controller.removeTarget(target.id)}
                                        >
                                            <TrashIcon size={14} />
                                        </button>
                                        <button type="button" className="button primary small-button" disabled={state.isStarting} onClick={() => launch(target)}>
                                            <PlayIcon size={13} /> Setup
                                        </button>
                                        <button type="button" className="button subtle small-button" title="Open the project dashboard preview" disabled={state.isStarting} onClick={() => void controller.launchTarget(target, "dashboard")}>
                                            Dashboard
                                        </button>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </section>
            ) : null}

            <section className="card new-setup-card" aria-labelledby="new-setup-title">
                <div className="section-heading">
                    <div>
                        <h2 id="new-setup-title">Start a new setup</h2>
                        <p className="muted">Choose an existing application repository, create a new one, or create or update a shared ALM4Dataverse repository.</p>
                    </div>
                </div>

                <div className="form-section">
                    <div className="field-label">Pipeline platform</div>
                    <ProviderChoice compact value={state.provider} disabled={state.isStarting} onChange={controller.setProvider} />
                </div>

                <div className="form-section">
                    <div className="field-label">Project target</div>
                    <div className="target-tabs" role="tablist" aria-label="Setup target type">
                        {targetKindButton("repository", "Existing repository", "Choose a repository that already exists.", GlobeIcon)}
                        {targetKindButton("newRepository", "New repository", "Create a new GitHub or Azure DevOps repository.", GlobeIcon)}
                        {targetKindButton("folder", "Existing folder", "Use an existing project folder or clone.", FolderIcon)}
                        {targetKindButton("createSharedRepository", "Create shared repository", "Create a shared ALM4Dataverse repository copy without an application repository.", GlobeIcon)}
                        {targetKindButton("updateSharedRepository", "Update shared repository", "Update an existing shared ALM4Dataverse repository copy on its own.", RefreshIcon)}
                    </div>

                    {state.targetKind === "folder" ? (
                        <div className="target-panel">
                            <button
                                type="button"
                                className={`folder-picker${state.workingDirectory ? " has-path" : ""}`}
                                onClick={() => void controller.chooseFolder()}
                            >
                                <span className="folder-icon">
                                    <FolderIcon size={20} />
                                </span>
                                <span className="folder-copy">
                                    {state.workingDirectory ? (
                                        <>
                                            <span className="folder-label">Project folder</span>
                                            <code className="folder-path">{state.workingDirectory}</code>
                                        </>
                                    ) : (
                                        <>
                                            <span className="folder-label">Select a folder</span>
                                            <span className="muted small">Use an empty folder for a new application, or a clone.</span>
                                        </>
                                    )}
                                </span>
                                <span className="button subtle">{state.workingDirectory ? "Change" : "Browse"}</span>
                            </button>
                        </div>
                    ) : isRepositoryTarget ? (
                        <div className="target-panel repository-panel">
                            <div className="repository-account">
                                <div className="repository-account-copy">
                                    <span className={`provider-icon small ${state.provider}`}>
                                        {state.provider === "github" ? <GitHubIcon size={15} /> : <AzureDevOpsIcon size={15} />}
                                    </span>
                                    <div>
                                        <strong>{signedIn ? `Connected${account ? ` as ${account}` : ""}` : "Not connected"}</strong>
                                        <span className="muted small">
                                            {signedIn
                                                ? `${repositories.length} repositor${repositories.length === 1 ? "y" : "ies"} available.`
                                                : `Sign in to ${providerLabel(state.provider)} to browse existing repositories.`}
                                        </span>
                                    </div>
                                </div>
                                <div className="repository-account-actions">
                                    {signedIn ? (
                                        <>
                                            <button
                                                type="button"
                                                className="button subtle"
                                                disabled={state.repositoryListLoading || state.isStarting}
                                                onClick={() => void controller.loadRepositories()}
                                            >
                                                <RefreshIcon size={14} /> Refresh
                                            </button>
                                            <button
                                                type="button"
                                                className="button subtle"
                                                disabled={state.repositoryListLoading || state.isStarting}
                                                onClick={() => void controller.signIn(true)}
                                            >
                                                Switch account
                                            </button>
                                        </>
                                    ) : (
                                        <button type="button" className="button primary" disabled={state.repositoryListLoading || state.isStarting} onClick={() => void controller.signIn()}>
                                            Sign in
                                        </button>
                                    )}
                                </div>
                            </div>

                            {state.repositoryListLoading ? (
                                <div className="repository-loading">
                                    <span className="spinner" aria-hidden />
                                    <span>Checking sign-in and loading repositories…</span>
                                </div>
                            ) : signedIn ? (
                                <>
                                    {state.repositoryListError ? (
                                        <div className="notice warning compact-inline">
                                            <AlertIcon size={14} />
                                            <span>{state.repositoryListError}</span>
                                        </div>
                                    ) : null}
                                    <div className="repository-browser">
                                        <label className="search-field">
                                            <SearchIcon size={15} />
                                            <input
                                                value={repositorySearch}
                                                onChange={(event) => setRepositorySearch(event.target.value)}
                                                placeholder="Search repositories"
                                                autoComplete="off"
                                                spellCheck={false}
                                            />
                                        </label>
                                        <div className="repository-list" role="listbox" aria-label="Repositories">
                                            {filteredRepositories.length === 0 ? (
                                                <div className="repository-empty">No repositories match.</div>
                                            ) : (
                                                filteredRepositories.map((repository) => {
                                                    const selected = selectedRepository?.id === repository.id;
                                                    return (
                                                        <button
                                                            key={repository.id}
                                                            type="button"
                                                            role="option"
                                                            aria-selected={selected}
                                                            className={`repository-row${selected ? " selected" : ""}`}
                                                            onClick={() => controller.setRepository(repository)}
                                                        >
                                                            <span className="repository-row-icon">
                                                                {state.provider === "github" ? <GitHubIcon size={16} /> : <AzureDevOpsIcon size={16} />}
                                                            </span>
                                                            <span className="repository-row-copy">
                                                                <strong>{repositoryLabel(repository)}</strong>
                                                                <span>{repositoryDetail(repository)}</span>
                                                            </span>
                                                            {repository.defaultBranch ? <code className="repository-branch">{repository.defaultBranch}</code> : null}
                                                            {selected ? <CheckIcon size={15} /> : null}
                                                        </button>
                                                    );
                                                })
                                            )}
                                        </div>
                                    </div>
                                </>
                            ) : state.repositoryListError ? (
                                <div className="notice danger compact-inline">
                                    <AlertIcon size={14} />
                                    <div>
                                        <span>{state.repositoryListError}</span>
                                        <button type="button" className="link-button" onClick={() => void controller.loadRepositories()}>
                                            Try again
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="repository-empty signed-out">
                                    <GlobeIcon size={18} />
                                    <div>
                                        <strong>Sign in to browse repositories</strong>
                                        <span className="muted small">Or enter an existing repository address below without signing in.</span>
                                    </div>
                                </div>
                            )}

                            {selectedRepository ? (
                                <div className="selected-repository">
                                    <CheckIcon size={14} />
                                    <span>
                                        <strong>{repositoryLabel(selectedRepository)}</strong>
                                        <span className="muted"> {repositoryDetail(selectedRepository)}</span>
                                    </span>
                                </div>
                            ) : null}

                            <details className="manual-repo" open={!signedIn && !state.repositoryListLoading}>
                                <summary>Enter a repository manually</summary>
                                {state.provider === "github" ? (
                                    <div className="manual-repo-row">
                                        <input
                                            value={manualFullName}
                                            onChange={(event) => setManualFullName(event.target.value)}
                                            placeholder="owner/repository"
                                            autoComplete="off"
                                            spellCheck={false}
                                        />
                                        <button type="button" className="button subtle" onClick={() => chooseManualRepository("github")}>
                                            Use repository
                                        </button>
                                    </div>
                                ) : (
                                    <div className="manual-repo-grid">
                                        <input value={manualOrganization} onChange={(event) => setManualOrganization(event.target.value)} placeholder="Organization" autoComplete="off" spellCheck={false} />
                                        <input value={manualProject} onChange={(event) => setManualProject(event.target.value)} placeholder="Project" autoComplete="off" spellCheck={false} />
                                        <input value={manualRepositoryName} onChange={(event) => setManualRepositoryName(event.target.value)} placeholder="Repository" autoComplete="off" spellCheck={false} />
                                        <button type="button" className="button subtle" onClick={() => chooseManualRepository("azdo")}>
                                            Use repository
                                        </button>
                                    </div>
                                )}
                                {manualError ? <p className="field-error">{manualError}</p> : null}
                            </details>
                        </div>
                    ) : state.targetKind === "createSharedRepository" ? (
                        <div className="target-panel new-repository-panel">
                            <p>
                                Setup creates and seeds a shared ALM4Dataverse repository copy from upstream. No application
                                repository or local checkout is needed. After it finishes, run setup in each application
                                repository, select the new shared repository and the branch or version to follow, then
                                preview and apply.
                            </p>
                        </div>
                    ) : state.targetKind === "updateSharedRepository" ? (
                        <div className="target-panel new-repository-panel">
                            <p>
                                Setup updates an existing shared ALM4Dataverse repository copy from upstream without opening an
                                application repository. After it finishes, each application repository still applies the shared
                                update as needed.
                            </p>
                        </div>
                    ) : (
                        <div className="target-panel new-repository-panel">
                            <p>
                                Creating a new repository requires permission in GitHub or Azure DevOps. If you do not have
                                permission, have the repository created first, then choose <strong>Existing repository</strong>.
                            </p>
                        </div>
                    )}
                </div>

                <div className="form-section pinned-release-section">
                    <h3>ALM4Dataverse version</h3>
                    <label className="version-field">
                        <span className="field-label">Version</span>
                        <select
                            aria-label="Version"
                            value={PINNED_RELEASE.tag}
                            onChange={() => undefined}
                        >
                            <option value={PINNED_RELEASE.tag}>{PINNED_RELEASE.version}</option>
                        </select>
                    </label>
                    <p className="muted pinned-release-note">
                        This version of the tool can install ALM4Dataverse version {PINNED_RELEASE.version} only due to policy
                        restrictions that prevent us from allowing you to select. To use a different ALM4Dataverse version,
                        install the matching tool version.
                    </p>
                </div>

                {state.prerequisiteCheckLoading ? (
                    <div className="form-section setup-prerequisites" aria-labelledby="setup-prerequisites-title">
                        <h3 id="setup-prerequisites-title">Setup prerequisites</h3>
                        <p className="muted" role="status">Checking prerequisites for the pinned setup release…</p>
                    </div>
                ) : null}
                {unmetPrerequisites.length > 0 ? (
                    <div className="form-section setup-prerequisites" aria-labelledby="setup-prerequisites-title">
                        <h3 id="setup-prerequisites-title">Setup prerequisites</h3>
                        <div className="notice prerequisite-notice warning" role="status">
                            <ShieldIcon size={15} />
                            <ul className="prerequisite-list">
                                {unmetPrerequisites.map((item) => (
                                    <li key={item.id}>
                                        <span>{item.name} ({item.command})</span>
                                        <strong className="prerequisite-missing">Missing</strong>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                ) : null}
                {state.prerequisiteCheckError ? (
                    <div className="notice warning compact-inline prerequisite-notice" role="alert">
                        <AlertIcon size={15} />
                        <span>{state.prerequisiteCheckError} Setup can still be started.</span>
                        <button type="button" className="link-button" onClick={() => void controller.loadPrerequisites()}>
                            Try again
                        </button>
                    </div>
                ) : null}

                <div className="start-row">
                    <div className="start-hint">
                        {macOs ? (
                            <span className="muted">
                                <AlertIcon size={14} /> This tool supports Windows and Linux. macOS is not supported.
                            </span>
                        ) : !controller.host.isDesktop ? (
                            <span className="muted">
                                <AlertIcon size={14} /> This tool requires Power Platform ToolBox Desktop.
                            </span>
                        ) : isRepositoryTarget && !selectedRepository ? (
                            <span className="muted">Choose or enter an existing repository to continue.</span>
                        ) : state.targetKind === "newRepository" ? (
                            <span className="muted">
                                <ShieldIcon size={14} /> Setup will guide you through creating a new repository. The dashboard requires an existing folder or repository.
                            </span>
                        ) : isSharedRepositoryOnly ? (
                            <span className="muted">
                                <ShieldIcon size={14} /> Setup will open the shared repository workflow without an application repository. The dashboard requires an existing folder or repository.
                            </span>
                        ) : !isRepositoryTarget && !state.workingDirectory ? (
                            <span className="muted">Choose a working folder to continue.</span>
                        ) : isRepositoryTarget ? (
                            <span className="muted">
                                <ShieldIcon size={14} /> Setup clones the remote repository into a temporary workspace; no local checkout is required.
                            </span>
                        ) : (
                            <span className="muted">
                                <ShieldIcon size={14} /> The pinned ALM4Dataverse script is downloaded and verified before it runs.
                            </span>
                        )}
                    </div>
                    <div className="start-actions">
                        <button type="button" className="button primary large" disabled={!canStart} onClick={() => void controller.start()}>
                            <PlayIcon size={16} />
                            Start setup
                        </button>
                        <button type="button" className="button subtle large" title="Open the project dashboard preview" disabled={!canOpenDashboard} onClick={() => void controller.start(undefined, "dashboard")}>
                            Open dashboard
                        </button>
                    </div>
                </div>
            </section>
        </section>
    );
}
