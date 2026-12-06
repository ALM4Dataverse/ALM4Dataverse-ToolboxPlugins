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
    TerminalIcon,
    TrashIcon,
} from "../components/Icons";
import type { Provider, SavedTarget, TargetKind } from "../types";
import type { SetupController } from "../state/useSetupController";
import { providerLabel, repositoryDetail, repositoryLabel, savedTargetDescription } from "../state/targets";

export interface PrepareViewProps {
    controller: SetupController;
}

export function PrepareView({ controller }: PrepareViewProps) {
    const { state } = controller;
    const [advancedOpen, setAdvancedOpen] = useState(Boolean(state.tenantId || state.ref || state.port));
    const [repositorySearch, setRepositorySearch] = useState("");
    const [manualError, setManualError] = useState<string | null>(null);
    const [manualFullName, setManualFullName] = useState("");
    const [manualOrganization, setManualOrganization] = useState("");
    const [manualProject, setManualProject] = useState("");
    const [manualRepositoryName, setManualRepositoryName] = useState("");
    const macOs = isMacOs();

    const isRepositoryTarget = state.targetKind === "repository";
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
    const account = state.repositoryList?.account ?? state.signInAccount;
    const visibleSourceReleases = state.sourceReleases.filter((release) => !release.isPrerelease || state.showPrereleases);
    const selectedSourceRelease = state.sourceReleases.some((release) => release.tag === state.sharedRepositoryRef)
        ? state.sharedRepositoryRef
        : "";
    const hasAzureRefContext =
        state.targetKind === "folder"
            ? Boolean(state.sourceConfiguration?.targetOrganization && state.sourceConfiguration.targetProject)
            : Boolean(selectedRepository?.organization && selectedRepository.project);
    const canStart =
        controller.host.isDesktop &&
        !macOs &&
        !state.isStarting &&
        !state.sourceConfigurationLoading &&
        (state.targetKind === "folder" ? Boolean(state.workingDirectory) : Boolean(selectedRepository));
    const userInstalledPrerequisites =
        state.prerequisiteCheck?.prerequisites.filter((item) => !item.setupWillInstall) ?? [];

    useEffect(() => {
        if (isRepositoryTarget) {
            void controller.loadRepositories();
        }
    }, [controller.loadRepositories, isRepositoryTarget, state.provider]);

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

    const targetKindButton = (kind: TargetKind, label: string, Icon: typeof FolderIcon) => (
        <button
            type="button"
            role="tab"
            aria-selected={state.targetKind === kind}
            className={`target-tab${state.targetKind === kind ? " selected" : ""}`}
            onClick={() => controller.setTargetKind(kind)}
        >
            <Icon size={15} />
            {label}
        </button>
    );

    return (
        <section className="view prepare-view" aria-label="ALM4Dataverse setup">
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
                                    <button type="button" className="saved-card-main" disabled={state.isStarting} onClick={() => launch(target)}>
                                        <span className={`saved-provider-icon ${target.provider}`}>
                                            <ProviderIcon size={18} />
                                        </span>
                                        <span className="saved-copy">
                                            <span className="saved-title">{target.label}</span>
                                            <span className="saved-target">{savedTargetDescription(target)}</span>
                                        </span>
                                        <span className={`saved-kind ${target.kind}`}>
                                            {target.kind === "folder" ? <FolderIcon size={12} /> : <GlobeIcon size={12} />}
                                            {target.kind === "folder" ? "Folder" : providerLabel(target.provider)}
                                        </span>
                                    </button>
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
                        <p className="muted">Choose a local folder or existing repository, then start setup or open the project dashboard.</p>
                    </div>
                </div>

                <div className="form-section">
                    <div className="field-label">Pipeline platform</div>
                    <ProviderChoice compact value={state.provider} disabled={state.isStarting} onChange={controller.setProvider} />
                </div>

                <div className="form-section">
                    <div className="field-label">Project target</div>
                    <div className="target-tabs" role="tablist" aria-label="Setup target type">
                        {targetKindButton("folder", "Local folder", FolderIcon)}
                        {targetKindButton("repository", "Remote repository", GlobeIcon)}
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
                            <p className="target-hint">
                                Setup writes its configuration here. Once you start it, this folder appears in Saved setups.
                            </p>
                        </div>
                    ) : (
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
                                        <button type="button" className="button subtle" disabled={state.repositoryListLoading} onClick={() => void controller.loadRepositories()}>
                                            <RefreshIcon size={14} /> Refresh
                                        </button>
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
                                        <span className="muted small">Or enter a repository address below without signing in.</span>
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
                    )}
                </div>

                <div className="form-section shared-source-section">
                    <h3>ALM4Dataverse version</h3>
                    <div className="shared-source-controls">
                        <label className="shared-source-field">
                            <span className="field-label">Shared repository</span>
                            <input
                                aria-label="Shared repository"
                                value={state.sharedRepository}
                                onChange={(event) => controller.setSharedRepository(event.target.value)}
                                placeholder={state.provider === "github" ? "owner/repository" : "Repository name"}
                                autoComplete="off"
                                spellCheck={false}
                            />
                            <small className="muted">
                                {state.sourceConfiguration?.exists
                                    ? "Defaults loaded from this folder's alm-config.psd1."
                                    : "Fresh targets default to the ALM4Dataverse shared repository."}
                            </small>
                        </label>
                        <div className="shared-source-version-field">
                            <label className="shared-source-field">
                                <span className="field-label">Version</span>
                                <select
                                    aria-label="Version"
                                    value={selectedSourceRelease}
                                    disabled={state.sourceReleasesLoading || state.sourceReleases.length === 0}
                                    onChange={(event) => {
                                        if (event.target.value) {
                                            controller.setSharedRepositoryRef(event.target.value);
                                        }
                                    }}
                                >
                                    <option value="">Select a version to set the ref</option>
                                    {visibleSourceReleases.map((release) => (
                                        <option key={`${release.kind}:${release.tag}`} value={release.tag}>
                                            {release.version}{release.kind === "release" ? "" : ` (${release.kind})`}
                                            {release.isPrerelease ? " (prerelease)" : ""}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="release-prerelease-toggle">
                                <input
                                    type="checkbox"
                                    checked={state.showPrereleases}
                                    onChange={(event) => controller.setShowPrereleases(event.target.checked)}
                                />
                                Show prereleases
                            </label>
                            {state.sourceReleasesLoading ? <small className="muted">Loading versions for {state.sharedRepository}…</small> : null}
                            {state.provider === "azdo" && !hasAzureRefContext ? (
                                <small className="muted">
                                    Select an Azure DevOps repository target or use a folder with an Azure DevOps remote to browse refs. You can still enter one manually.
                                </small>
                            ) : null}
                        </div>
                    </div>
                    {state.sourceConfigurationLoading ? <small className="muted">Reading alm-config.psd1…</small> : null}
                    {state.sourceConfigurationError ? (
                        <div className="notice warning compact-inline" role="alert">
                            <AlertIcon size={14} />
                            <span>{state.sourceConfigurationError} You can still enter the repository and ref manually.</span>
                        </div>
                    ) : null}
                    {state.sourceReleasesError ? (
                        <div className="notice warning compact-inline" role="alert">
                            <AlertIcon size={14} />
                            <span>{state.sourceReleasesError}</span>
                            <button type="button" className="link-button" onClick={() => void controller.loadSharedVersions()}>
                                Try again
                            </button>
                        </div>
                    ) : null}
                </div>

                <details className="advanced" open={advancedOpen} onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}>
                    <summary>
                        <TerminalIcon size={16} />
                        Advanced options
                    </summary>
                    <div className="advanced-grid">
                        <label>
                            <span>Tenant ID or domain</span>
                            <input
                                value={state.tenantId}
                                onChange={(event) => controller.setTenantId(event.target.value)}
                                placeholder="contoso.onmicrosoft.com"
                                autoComplete="off"
                                spellCheck={false}
                            />
                            <small className="muted">Optional. Restricts the Microsoft sign-in to one tenant.</small>
                        </label>
                        <label>
                            <span>Canonical ALM4Dataverse ref</span>
                            <input
                                value={state.ref}
                                onChange={(event) => controller.setRef(event.target.value)}
                                placeholder="Use the release default"
                                autoComplete="off"
                                spellCheck={false}
                            />
                            <small className="muted">Optional branch, tag or commit used as the canonical update base.</small>
                        </label>
                        <label>
                            <span>Shared source ref</span>
                            <input
                                aria-label="Shared source ref"
                                value={state.sharedRepositoryRef}
                                onChange={(event) => controller.setSharedRepositoryRef(event.target.value)}
                                placeholder="stable"
                                autoComplete="off"
                                spellCheck={false}
                            />
                            <small className="muted">Branch, tag or commit from the shared repository above.</small>
                        </label>
                        <label>
                            <span>Loopback port</span>
                            <input
                                type="number"
                                min={1024}
                                max={65535}
                                value={state.port ?? ""}
                                onChange={(event) => controller.setPort(event.target.value ? Number(event.target.value) : null)}
                                placeholder="Automatic"
                            />
                            <small className="muted">Optional fixed port for the local setup host.</small>
                        </label>
                    </div>
                </details>

                <div className="form-section setup-prerequisites" aria-labelledby="setup-prerequisites-title">
                    <h3 id="setup-prerequisites-title">Setup prerequisites</h3>
                    <p className="muted">
                        Setup-managed installs are handled automatically. Any prerequisite shown as missing must be installed manually.
                    </p>
                    {state.prerequisiteCheckLoading ? (
                        <p className="muted" role="status">Checking prerequisites for the selected setup release…</p>
                    ) : null}
                    {state.prerequisiteCheck ? (
                        <div
                            className={`notice prerequisite-notice${userInstalledPrerequisites.some((item) => !item.present) ? " warning" : " info"}`}
                            role="status"
                        >
                            <ShieldIcon size={15} />
                            <div>
                                <strong>ALM4Dataverse setup {state.prerequisiteCheck.setupVersion}</strong>
                                {userInstalledPrerequisites.length > 0 ? (
                                    <ul className="prerequisite-list">
                                        {userInstalledPrerequisites.map((item) => (
                                            <li key={item.id}>
                                                <span>{item.name} ({item.command})</span>
                                                <strong className={item.present ? "prerequisite-present" : "prerequisite-missing"}>
                                                    {item.present ? "Present" : "Missing"}
                                                </strong>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="muted small">No tools need to be installed manually.</p>
                                )}
                            </div>
                        </div>
                    ) : null}
                    {state.prerequisiteCheckError ? (
                        <div className="notice warning prerequisite-notice" role="alert">
                            <AlertIcon size={15} />
                            <div>
                                <span>{state.prerequisiteCheckError} Setup can still be started.</span>
                                <button type="button" className="link-button" onClick={() => void controller.loadPrerequisites()}>
                                    Try again
                                </button>
                            </div>
                        </div>
                    ) : null}
                </div>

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
                            <span className="muted">Choose or enter a repository to continue.</span>
                        ) : !isRepositoryTarget && !state.workingDirectory ? (
                            <span className="muted">Choose a working folder to continue.</span>
                        ) : state.sourceConfigurationLoading ? (
                            <span className="muted">Reading this folder's ALM4Dataverse source settings…</span>
                        ) : isRepositoryTarget ? (
                            <span className="muted">
                                <ShieldIcon size={14} /> Setup clones the remote repository into a temporary workspace; no local checkout is required.
                            </span>
                        ) : (
                            <span className="muted">
                                <ShieldIcon size={14} /> The script is downloaded from the ALM4Dataverse release and verified before it runs.
                            </span>
                        )}
                    </div>
                    <div className="start-actions">
                        <button type="button" className="button primary large" disabled={!canStart} onClick={() => void controller.start()}>
                            <PlayIcon size={16} />
                            Start setup
                        </button>
                        <button type="button" className="button subtle large" title="Open the project dashboard preview" disabled={!canStart} onClick={() => void controller.start(undefined, "dashboard")}>
                            Open dashboard
                        </button>
                    </div>
                </div>
            </section>
        </section>
    );
}
