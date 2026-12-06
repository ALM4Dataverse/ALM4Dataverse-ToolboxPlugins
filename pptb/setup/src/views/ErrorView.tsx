import { useState } from "react";
import { buildManualSetupCommand } from "../commands/setupCommand";
import { AlertIcon, CopyIcon, PlayIcon, TerminalIcon } from "../components/Icons";
import type { SetupController } from "../state/useSetupController";

export interface ErrorViewProps {
    controller: SetupController;
}

export function ErrorView({ controller }: ErrorViewProps) {
    const { state } = controller;
    const [confirmStop, setConfirmStop] = useState(false);
    const signin = state.operation === "signin";
    const dashboard = state.operation === "dashboard";
    const started = Boolean(state.setup) && !signin;
    const networkRequirement =
        state.provider === "github"
            ? "Check network access to github.com, api.github.com and login.microsoftonline.com."
            : "Check network access to dev.azure.com and login.microsoftonline.com.";

    let manualCommand = "";
    try {
        const options = {
            provider: state.provider,
            workingDirectory: state.workingDirectory,
            tenantId: state.tenantId,
            ref: state.ref,
            dashboard,
        };
        manualCommand = buildManualSetupCommand(state.port === null ? options : { ...options, port: state.port });
    } catch {
        manualCommand = "";
    }

    const diagnostics = [
        `ALM4Dataverse ${dashboard ? "dashboard" : "Setup"} diagnostics`,
        `Host: ${controller.host.kind}`,
        `Phase: ${state.phase}`,
        `Provider: ${state.provider}`,
        `Project folder: ${state.workingDirectory || "(not selected)"}`,
        `Release: ${state.release?.version ?? "(not resolved)"}`,
        `${dashboard ? "Dashboard" : "Setup"} PID: ${state.setup?.pid ?? "(not started)"}`,
        `${dashboard ? "Dashboard" : "Wizard"} port: ${state.wizardTarget?.port ?? "(not started)"}`,
        `Worker error: ${state.error ?? "(none)"}`,
        `Handshake error: ${state.handshakeError ?? "(none)"}`,
        `Status: ${state.status ? JSON.stringify({ running: state.status.running, exitCode: state.status.exitCode, lastError: state.status.lastError }) : "(none)"}`,
    ].join("\n");

    return (
        <section className="view error-view" aria-labelledby="error-title">
            <div className="error-hero">
                <span className="error-icon" aria-hidden>
                    <AlertIcon size={26} />
                </span>
                <div>
                    <div className="eyebrow">{signin ? "Connection failed" : started ? `${dashboard ? "Dashboard" : "Setup"} stopped` : "Could not start"}</div>
                        <h1 id="error-title">{signin ? "Sign-in did not complete" : started ? `${dashboard ? "Dashboard" : "Setup"} stopped before it finished` : `${dashboard ? "Dashboard" : "Setup"} could not start`}</h1>
                    <p>{state.error ?? "An unexpected error occurred."}</p>
                </div>
            </div>

            <div className={signin ? "error-grid single" : "error-grid"}>
                <div className="card">
                    <h2>What to check</h2>
                    <ul className="requirements">
                        <li>
                            <TerminalIcon size={14} /> The worker bundles PowerShell through the PowerShell SDK; a separate PowerShell 7 install is not required.
                        </li>
                        <li>Install the .NET 10 runtime (or later) required by the setup worker.</li>
                        <li>Check the selected setup release's output or log for its version-specific tool requirements.</li>
                        <li>Allow the native setup worker when ToolBox asks for consent.</li>
                        <li>{networkRequirement}</li>
                        <li>Check that the selected folder is writable and not inside a protected location.</li>
                    </ul>

                    <div className="error-actions">
                        {!started || signin ? (
                            <button type="button" className="button primary" onClick={() => void controller.reset()}>
                                Back to setups
                            </button>
                        ) : null}
                        <button type="button" className="button subtle" onClick={() => void controller.copyText(diagnostics)}>
                            <CopyIcon size={14} /> Copy diagnostics
                        </button>
                        {started && !confirmStop ? (
                            <button type="button" className="button danger" onClick={() => setConfirmStop(true)}>
                                {dashboard ? "Close dashboard" : "Stop setup"}
                            </button>
                        ) : null}
                    </div>

                    {confirmStop ? (
                        <div className="notice danger">
                            <AlertIcon size={16} />
                            <div>
                                <strong>{dashboard ? "Close the dashboard?" : "Stop the setup process?"}</strong>
                                <p>{dashboard ? "Any actions already dispatched continue in the provider." : "Changes already applied are not rolled back. Prefer the wizard's Cancel action when it is reachable."}</p>
                                <div className="notice-actions">
                                    <button type="button" className="button danger" onClick={() => void controller.stop()}>
                                        {dashboard ? "Close dashboard" : "Stop setup"}
                                    </button>
                                    <button type="button" className="button subtle" onClick={() => setConfirmStop(false)}>
                                        Keep running
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : null}
                </div>

                {signin ? null : <div className="card">
                    <h2>Manual fallback</h2>
                    <p className="muted">
                        If the worker cannot run, you can still open the same {dashboard ? "dashboard" : "setup"} from PowerShell.
                        The embedded view will not attach in this mode.
                    </p>
                    {manualCommand ? (
                        <>
                            <pre className="command-block">{manualCommand}</pre>
                            <button type="button" className="button subtle" onClick={() => void controller.copyText(manualCommand)}>
                                <CopyIcon size={14} /> Copy command
                            </button>
                        </>
                    ) : (
                        <p className="muted">Select a working folder first.</p>
                    )}
                    <p className="muted tiny">
                        <PlayIcon size={12} /> The manual command does not include a token. The host prints its URL in the
                        terminal.
                    </p>
                </div>}
            </div>
        </section>
    );
}
