import { ShieldIcon } from "../components/Icons";
import type { SetupController } from "../state/useSetupController";

export interface WorkerWelcomeViewProps {
    controller: SetupController;
}

export function WorkerWelcomeView({ controller }: WorkerWelcomeViewProps) {
    const checking = !controller.workerAuthorizationChecked;

    return (
        <section className="view prepare-view" aria-label="Setup worker permission">
            <section className="card new-setup-card">
                <div className="section-heading">
                    <div>
                        <h2>Your permission is needed to continue</h2>
                        <p className="muted">One permission is needed before setup can begin.</p>
                    </div>
                </div>

                <div className="notice warning setup-safety">
                    <ShieldIcon />
                    <div>
                        <strong>Why the setup worker needs permission</strong>
                        <p>
                            Setup can't currently run within the Power Platform Toolbox sandbox because it needs to use
                            Git and other tools on your computer to prepare and launch the setup wizard. A separate
                            worker handles those tasks, and Power Platform Toolbox will ask your permission before it
                            runs.
                        </p>
                    </div>
                </div>

                <p className="muted">
                    Continuing downloads the required setup tools to temporary ToolBox files and starts the worker so it
                    can check your workspace. It does not start an ALM4Dataverse setup run or make repository or
                    Dataverse changes. ToolBox remembers successful permission for this version.
                </p>

                {controller.workerAuthorizationError ? (
                    <div className="notice danger compact-inline" role="alert">
                        {controller.workerAuthorizationError}
                    </div>
                ) : null}
                {controller.workerAuthorizationWarning ? (
                    <div className="notice warning compact-inline" role="alert">
                        {controller.workerAuthorizationWarning}
                    </div>
                ) : null}

                <div className="start-row">
                    <div className="start-hint">
                        {checking ? (
                            <span className="muted" role="status">Checking saved permission…</span>
                        ) : controller.workerAuthorizationPending ? (
                            <span className="muted" role="status">Waiting for Power Platform ToolBox…</span>
                        ) : (
                            <span className="muted">You can review each setup action before it changes anything.</span>
                        )}
                    </div>
                    <div className="start-actions">
                        <button
                            type="button"
                            className="button primary large"
                            disabled={checking || controller.workerAuthorizationPending}
                            onClick={() => void controller.authorizeWorker()}
                        >
                            {controller.workerAuthorizationPending ? <span className="spinner" aria-hidden="true" /> : <ShieldIcon size={16} />}
                            {controller.workerAuthorizationPending ? "Requesting permission…" : "Continue"}
                        </button>
                    </div>
                </div>
            </section>
        </section>
    );
}
