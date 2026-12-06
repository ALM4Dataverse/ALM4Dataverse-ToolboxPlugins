import { useEffect, useRef, useState } from "react";
import type { WizardState } from "../api/wizardBridge";
import { createWizardBridge } from "../api/wizardBridge";
import type { WizardBridge } from "../api/wizardBridge";
import { AlertIcon, AzureDevOpsIcon, GitHubIcon, InfoIcon, MoonIcon, RefreshIcon, SunIcon } from "../components/Icons";
import type { SetupController } from "../state/useSetupController";

const SETUP_DOCS = "https://github.com/ALM4Dataverse/ALM4Dataverse/blob/main/docs/setup/automated-setup.md";
const HEARTBEAT_FRESH_MS = 30_000;

export interface SetupViewProps {
    controller: SetupController;
}

export function SetupView({ controller }: SetupViewProps) {
    const { state } = controller;
    const target = state.wizardTarget;
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const bridgeRef = useRef<WizardBridge | null>(null);
    const controllerRef = useRef(controller);
    controllerRef.current = controller;

    const [loaded, setLoaded] = useState(false);
    const [wizardState, setWizardState] = useState<WizardState | null>(null);
    const [bridgeError, setBridgeError] = useState<string | null>(null);
    const [lastHeartbeat, setLastHeartbeat] = useState<number | null>(null);
    const [confirmStop, setConfirmStop] = useState(false);

    useEffect(() => {
        if (!target || !iframeRef.current) {
            return;
        }
        const bridge = createWizardBridge({
            iframe: iframeRef.current,
            origin: target.origin,
            onMessage: (message) => {
                setBridgeError(null);
                switch (message.type) {
                    case "open-url":
                        void controllerRef.current.openExternal(message.url);
                        break;
                    case "copy":
                        void controllerRef.current.copyText(message.text);
                        break;
                    case "state":
                        setWizardState(message.state);
                        break;
                    case "finished":
                        setWizardState((current) => ({ ...(current ?? { finished: true }), finished: true }));
                        void controllerRef.current.completeFromWizard(message.result);
                        break;
                    case "heartbeat":
                        setLastHeartbeat(Date.now());
                        break;
                }
            },
            onInvalid: (reason) => setBridgeError(reason),
        });
        bridgeRef.current = bridge;
        return () => {
            bridge.dispose();
            bridgeRef.current = null;
        };
    }, [target]);

    useEffect(() => {
        if (loaded) {
            bridgeRef.current?.postTheme(state.theme);
        }
    }, [loaded, state.theme]);

    if (!target) {
        return null;
    }

    const connected = lastHeartbeat !== null && Date.now() - lastHeartbeat < HEARTBEAT_FRESH_MS;
    const repository = state.handshake?.applicationRepository ?? wizardState?.repository ?? null;
    const rawVersion = state.handshake?.setupVersion ?? state.setup?.setupVersion ?? state.release?.version ?? "unknown";
    const version = rawVersion.replace(/^v/i, "");
    const signin = state.operation === "signin";
    const dashboard = state.operation === "dashboard";
    const providerLabel = state.provider === "github" ? "GitHub Actions" : "Azure DevOps";
    const ProviderIcon = state.provider === "github" ? GitHubIcon : AzureDevOpsIcon;

    const reload = () => {
        const iframe = iframeRef.current;
        if (!iframe) {
            return;
        }
        setLoaded(false);
        iframe.src = `${target.url}&_reload=${Date.now()}`;
    };

    return (
        <section className="view setup-view" aria-label={`ALM4Dataverse ${dashboard ? "dashboard" : "setup wizard"}`}>
            <div className="wizard-shell">
                <header className="app-header setup-header">
                    <div className="brand">
                        <img className="brand-logo" src="./logo.png" alt="ALM4Dataverse" />
                        <span className="brand-text">
                            <span>{signin ? "Connect" : dashboard ? "Dashboard" : "Setup"}</span>
                        </span>
                    </div>

                    <div className="setup-header-meta">
                        {repository ? (
                            <span className="repository-chip" title={repository}>
                                {repository}
                            </span>
                        ) : null}
                        <span className={`provider-chip ${state.provider}`}>
                            <ProviderIcon size={13} />
                            {providerLabel}
                        </span>
                        <span className="version-chip">v{version}</span>
                    </div>

                    <div className="header-actions setup-header-actions">
                        <button type="button" className="icon-button" onClick={reload} title={`Reload the ${dashboard ? "dashboard" : "wizard"}`} aria-label={`Reload the ${dashboard ? "dashboard" : "wizard"}`}>
                            <RefreshIcon />
                        </button>
                        <button type="button" className="icon-button" onClick={() => void controller.openExternal(dashboard ? `${SETUP_DOCS}#project-dashboard-preview` : SETUP_DOCS)} title={dashboard ? "Open the dashboard guide" : "Open the setup guide"} aria-label={dashboard ? "Open the dashboard guide" : "Open the setup guide"}>
                            <InfoIcon />
                        </button>
                        <button
                            type="button"
                            className="icon-button"
                            onClick={() => controller.setTheme(state.theme === "dark" ? "light" : "dark")}
                            aria-label={state.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                            title={state.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                        >
                            {state.theme === "dark" ? <SunIcon /> : <MoonIcon />}
                        </button>
                    </div>
                </header>

                {bridgeError ? (
                    <div className="notice warning compact">
                        <AlertIcon size={14} />
                        <span>Ignored an invalid message from the embedded wizard: {bridgeError}</span>
                    </div>
                ) : null}

                {confirmStop ? (
                    <div className="notice danger stop-banner">
                        <AlertIcon />
                        <div>
                            <strong>{signin ? "Stop connecting?" : dashboard ? "Close the dashboard?" : "Stop setup?"}</strong>
                            <p>
                                {signin
                                    ? "No setup changes are made during sign-in. You can safely stop and return to your setups."
                                    : dashboard
                                      ? "Stop the dashboard host when you are finished. Any actions already dispatched continue in the provider."
                                      : "Stopping now can leave resources partially created. ALM4Dataverse does not roll back changes from a stopped run. If possible, use the wizard's own Cancel action instead."}
                            </p>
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

                <div className="wizard-frame-wrapper">
                    <iframe
                        ref={iframeRef}
                        src={target.url}
                        title={`ALM4Dataverse ${dashboard ? "project dashboard" : "setup wizard"}`}
                        className="wizard-frame"
                        sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"
                        allow="clipboard-write"
                        referrerPolicy="no-referrer"
                        onLoad={() => {
                            setLoaded(true);
                            bridgeRef.current?.postTheme(state.theme);
                        }}
                    />
                    {!loaded ? (
                        <div className="wizard-loading">
                            <span className="spinner large" aria-hidden />
                            <span>{signin ? "Loading the sign-in page…" : `Loading the ${dashboard ? "dashboard" : "setup wizard"}…`}</span>
                        </div>
                    ) : null}
                </div>

                <div className="wizard-footer">
                    <span>{signin ? "Finish sign-in to return to your setups." : `${dashboard ? "Dashboard" : "Setup"} is running in the setup worker. Keep this tool open while you work.`}</span>
                    <div className="footer-actions">
                        <span className={`connection-state${connected ? " connected" : ""}`}>
                            <span className="dot" aria-hidden />
                            {connected ? "Connected" : "Embedded"}
                        </span>
                        {!confirmStop ? (
                            <button type="button" className="link-button danger" onClick={() => setConfirmStop(true)}>
                                {signin ? "Stop connecting" : dashboard ? "Close dashboard" : "Stop setup"}
                            </button>
                        ) : null}
                    </div>
                </div>
            </div>
        </section>
    );
}
