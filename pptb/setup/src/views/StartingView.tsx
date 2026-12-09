import type { SetupController } from "../state/useSetupController";
import { CheckIcon, ShieldIcon } from "../components/Icons";

const STAGES = [
    { id: "worker", label: "Start the setup worker" },
    { id: "release", label: "Resolve the latest verified release" },
    { id: "download", label: "Download the setup script" },
    { id: "verify", label: "Verify the script checksum" },
    { id: "start", label: "Start the setup host" },
    { id: "ready", label: "Wait for the local wizard" },
];

export interface StartingViewProps {
    controller: SetupController;
    startup?: boolean;
}

const STARTUP_STAGES = [
    { id: "repositories", label: "Check your sign-in and repositories" },
    { id: "prerequisites", label: "Check setup requirements" },
    { id: "versions", label: "Load shared setup versions" },
];

export function StartingView({ controller, startup = false }: StartingViewProps) {
    const { state } = controller;
    const signin = state.operation === "signin";
    const dashboard = state.operation === "dashboard";
    const local = state.release?.tag === "local";
    const stages = startup
        ? STARTUP_STAGES
        : local
        ? [
              { id: "worker", label: `Start the ${dashboard ? "dashboard" : "setup"} worker` },
              { id: "local", label: "Use the local setup script" },
              { id: "start", label: `Start the ${dashboard ? "dashboard" : "setup"} host` },
              { id: "ready", label: `Wait for the local ${dashboard ? "dashboard" : "wizard"}` },
          ]
        : dashboard
          ? [
                { id: "worker", label: "Start the dashboard worker" },
                { id: "release", label: "Resolve the latest verified release" },
                { id: "download", label: "Download the setup script" },
                { id: "verify", label: "Verify the script checksum" },
                { id: "start", label: "Start the dashboard host" },
                { id: "ready", label: "Wait for the local dashboard" },
            ]
          : STAGES;
    const currentIndex = stages.findIndex((stage) => stage.id === state.progressStage);
    const activeIndex = startup ? -1 : currentIndex === -1 ? 0 : currentIndex;
    const title = startup
        ? "Getting ALM4Dataverse ready"
        : signin
          ? "Getting the sign-in page ready"
          : `Starting ${dashboard ? "dashboard" : "setup"}`;
    const message = startup
        ? controller.startupMessage
        : state.progressMessage || (signin ? "Preparing the sign-in page…" : `Preparing the ${dashboard ? "dashboard" : "setup"} worker…`);

    return (
        <section className="view starting-view" aria-labelledby="starting-title">
            <div className="starting-card">
                <div className="starting-header">
                    <div>
                        <div className="eyebrow">{startup ? "One moment" : signin ? "Connecting" : dashboard ? "Opening dashboard" : "Starting setup"}</div>
                        <h1 id="starting-title">{title}</h1>
                        <p className="muted">
                            {startup
                                ? "We’re getting the tools ready and checking your workspace. The main screen will appear as soon as everything is ready."
                                : signin
                                  ? "The verified setup host will open here so you can connect the provider. Keep this tool open while you sign in."
                                  : "The first run may take a minute while the worker is downloaded and the setup script is verified."}
                        </p>
                        <div className="starting-status" role="status" aria-live="polite">
                            <span className="spinner large" aria-hidden />
                            <span>{message}</span>
                        </div>
                    </div>
                </div>

                <details className="starting-details">
                    <summary>{startup ? "What we’re checking" : "Show setup details"}</summary>
                    <ol className="stage-list">
                        {stages.map((stage, index) => {
                            const done = !startup && index < activeIndex;
                            const active = !startup && index === activeIndex;
                            return (
                                <li key={stage.id} className={done ? "done" : active ? "active" : "pending"}>
                                    <span className="stage-marker">{done ? <CheckIcon size={13} /> : index + 1}</span>
                                    <span>{stage.label}</span>
                                    {active ? <span className="stage-active-label">In progress</span> : null}
                                </li>
                            );
                        })}
                    </ol>

                    {state.release ? (
                        <div className="release-card">
                            <div>
                                <span className="eyebrow">{local ? "Local setup source" : "Verified release"}</span>
                                <strong>ALM4Dataverse {state.release.version}</strong>
                                <span className="muted small">{state.release.assetName}</span>
                            </div>
                            <div className="hash">
                                <ShieldIcon size={14} />
                                <code title={state.release.sha256}>
                                    {local ? "Development source" : `SHA-256 ${state.release.sha256.slice(0, 16)}…`}
                                </code>
                            </div>
                        </div>
                    ) : null}

                    <p className="muted tiny">
                        {startup
                            ? "This only prepares the worker and reads setup information. It does not start a setup run."
                            : `Keep this tool open. The ${dashboard ? "dashboard" : "setup"} runs in the worker owned by this tool.`}
                    </p>
                </details>
            </div>
        </section>
    );
}
