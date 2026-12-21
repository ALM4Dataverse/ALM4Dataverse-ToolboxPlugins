import { Checklist } from "../components/Checklist";
import { AlertIcon, CheckIcon, ExternalIcon, RefreshIcon } from "../components/Icons";
import type { SetupController } from "../state/useSetupController";

const SETUP_DOCS = "https://github.com/ALM4Dataverse/ALM4Dataverse/blob/main/docs/setup/automated-setup.md";

export interface DoneViewProps {
    controller: SetupController;
}

function repositoryUrlFrom(controller: SetupController): string | null {
    const { state } = controller;
    const resultUrl = state.result?.repositoryUrl;
    if (resultUrl) {
        return resultUrl;
    }
    const handshake = state.handshake;
    if (!handshake?.applicationRepository) {
        return null;
    }
    const value = handshake.applicationRepository;
    if (/^https?:\/\//i.test(value)) {
        return value;
    }
    if (handshake.provider === "github" && /^[^/\s]+\/[^/\s]+$/.test(value)) {
        return `https://github.com/${value}`;
    }
    return null;
}

export function DoneView({ controller }: DoneViewProps) {
    const { state } = controller;
    const handshake = state.handshake;
    const dashboard = state.operation === "dashboard";
    const sharedRepositoryOnly =
        state.operation === "setup" &&
        (state.targetKind === "createSharedRepository" || state.targetKind === "updateSharedRepository");
    const creatingSharedRepository = state.targetKind === "createSharedRepository";
    const result = state.result ?? handshake?.result ?? null;
    const cancelled = handshake?.cancelled === true;
    const failed = Boolean(handshake?.error) || (!cancelled && Boolean(state.error));
    const repositoryUrl = repositoryUrlFrom(controller);
    const provider = result?.provider ?? handshake?.provider ?? state.provider;

    const unverified = !handshake && !result;
    const title = dashboard
        ? cancelled
            ? "Dashboard was closed"
            : failed
              ? "Dashboard stopped"
              : "Dashboard closed"
        : cancelled
          ? "Setup was cancelled"
          : failed
            ? "Setup stopped"
            : unverified
              ? "Setup finished"
              : result?.applied === false
                ? "Setup finished without applying changes"
                : sharedRepositoryOnly
                  ? "Shared repository setup complete"
                  : "Setup is ready for the first export";

    const description = dashboard
        ? failed
            ? handshake?.error ?? state.error ?? "The dashboard process ended unexpectedly. Review the dashboard for details."
            : "The dashboard session has ended. Any actions already dispatched continue in the provider."
        : cancelled
          ? "No further action is needed. You can start setup again when you are ready."
          : failed
            ? handshake?.error ?? state.error ?? "The setup process ended unexpectedly. Review the setup window for details."
            : unverified
              ? "The setup window closed cleanly. This setup version did not report a result; review the repository and use the checklist below."
              : sharedRepositoryOnly
                ? "The shared repository run finished. No application repository was changed; each consuming application repository still needs to use the shared repository and apply its generated files."
                : "The wizard has closed. Use the checklist below to move from setup to the first export, build and test deployment.";

    return (
        <section className="view done-view" aria-labelledby="done-title">
            <div className={`done-hero ${cancelled || failed ? "neutral" : "success"}`}>
                <span className="done-icon" aria-hidden>
                    {cancelled || failed ? <AlertIcon size={26} /> : <CheckIcon size={26} />}
                </span>
                <div>
                    <div className="eyebrow">{cancelled ? "Cancelled" : failed ? "Stopped" : "Complete"}</div>
                    <h1 id="done-title">{title}</h1>
                    <p>{description}</p>
                </div>
            </div>

            {!dashboard && !handshake && !result ? (
                <div className="notice info">
                    <AlertIcon size={16} />
                    <div>
                        <strong>No handshake was found for this run.</strong>
                        <p>
                            The setup window may have been closed before it could write its result. If you completed the
                            wizard, the repository and checklist below still apply.
                        </p>
                        <button type="button" className="button subtle" onClick={() => void controller.refreshHandshake()}>
                            <RefreshIcon size={14} /> Refresh result
                        </button>
                    </div>
                </div>
            ) : null}

            <div className="summary-grid">
                <div className="summary-card">
                    <span className="eyebrow">Provider</span>
                    <strong>{provider === "github" ? "GitHub Actions" : "Azure DevOps"}</strong>
                </div>
                <div className="summary-card">
                    <span className="eyebrow">{dashboard ? "ALM4Dataverse version" : "Setup version"}</span>
                    <strong>{handshake?.setupVersion ?? state.setup?.setupVersion ?? state.release?.version ?? "Unknown"}</strong>
                </div>
                {!dashboard ? <div className="summary-card">
                    <span className="eyebrow">Applied</span>
                    <strong>{result?.applied === true ? "Yes" : result?.applied === false ? "No" : "Unknown"}</strong>
                </div> : null}
                <div className="summary-card">
                    <span className="eyebrow">Repository</span>
                    {repositoryUrl ? (
                        <button type="button" className="link-button" onClick={() => void controller.openExternal(repositoryUrl)}>
                            {handshake?.applicationRepository ?? "Open repository"} <ExternalIcon size={12} />
                        </button>
                    ) : (
                        <strong className="muted">Not reported</strong>
                    )}
                </div>
            </div>

            {result?.summary ? (
                <div className="notice info">
                    <AlertIcon size={16} />
                    <span>{result.summary}</span>
                </div>
            ) : null}

            {!dashboard && !cancelled && !failed && sharedRepositoryOnly ? (
                <div className="card checklist-card">
                    <div className="section-heading">
                        <div>
                            <h2>Next steps</h2>
                            <p className="muted">
                                {creatingSharedRepository ? (
                                    <>
                                        In each consuming application repository, run setup and choose{" "}
                                        <strong>Configure an existing repository</strong> (or{" "}
                                        <strong>Set up a new application repository</strong> for a new one). When setup
                                        asks for the shared workflow repository, select this shared repository and the
                                        branch or version to follow, then preview and apply. Setup saves the choice in{" "}
                                        <code>alm-config.psd1</code> and regenerates the workflow and pipeline files.
                                    </>
                                ) : (
                                    <>
                                        In each consuming application repository, run setup and apply the changes to use
                                        the updated shared repository. Repositories that follow a floating branch run{" "}
                                        <code>APPLY-CONFIG</code>, or setup and apply, when the template version changes.
                                        Repositories pinned to a fixed version ref run setup, move the ref forwards, and
                                        apply.
                                    </>
                                )}
                            </p>
                        </div>
                    </div>
                </div>
            ) : !dashboard && !cancelled && !failed ? (
                <div className="card checklist-card">
                    <div className="section-heading">
                        <div>
                            <h2>Next steps</h2>
                            <p className="muted">Setup is only the first step. Export the solutions, check the build and deploy to TEST.</p>
                        </div>
                    </div>
                    <Checklist provider={provider} repositoryUrl={repositoryUrl} onOpen={(url) => void controller.openExternal(url)} />
                </div>
            ) : null}

            <div className="done-actions">
                <button type="button" className="button primary" onClick={() => void controller.reset()}>
                    {dashboard ? "Open dashboard again" : "Start another setup"}
                </button>
                <button type="button" className="button subtle" onClick={() => void controller.openExternal(dashboard ? `${SETUP_DOCS}#project-dashboard-preview` : SETUP_DOCS)}>
                    <ExternalIcon size={14} /> {dashboard ? "Dashboard guide" : "Setup guide"}
                </button>
            </div>
        </section>
    );
}
