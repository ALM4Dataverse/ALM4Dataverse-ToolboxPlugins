import { useEffect, useState } from "react";
import { getPlatformOs, isMacOs } from "../api/platform";
import { getPrerequisites } from "../api/requirements";
import { ProviderChoice } from "../components/ProviderChoice";
import { AlertIcon, CheckIcon, DownloadIcon, FolderIcon, PlayIcon, RefreshIcon, ShieldIcon, TerminalIcon } from "../components/Icons";
import type { SetupController } from "../state/useSetupController";

export interface PrepareViewProps {
    controller: SetupController;
}

export function PrepareView({ controller }: PrepareViewProps) {
    const { state } = controller;
    const [advancedOpen, setAdvancedOpen] = useState(Boolean(state.tenantId || state.ref || state.port));
    const macOs = isMacOs();
    const platform = getPlatformOs();
    const platformLabel = platform === "windows" ? "Windows" : platform === "macos" ? "macOS" : "Linux";
    const prerequisites = getPrerequisites(state.provider, platform);
    const [availability, setAvailability] = useState<Record<string, boolean | null> | null>(null);
    const [checkNonce, setCheckNonce] = useState(0);
    const canStart = Boolean(state.workingDirectory) && controller.host.isDesktop && !macOs && !state.isStarting;

    useEffect(() => {
        let cancelled = false;
        const commands = Array.from(
            new Set(prerequisites.flatMap((item) => (item.command && !item.automatic ? [item.command] : []))),
        );
        if (commands.length === 0) {
            setAvailability({});
            return;
        }
        setAvailability(null);
        void (async () => {
            const entries: Array<readonly [string, boolean | null]> = [];
            for (const command of commands) {
                entries.push([command, await controller.host.checkCommand(command)] as const);
            }
            if (!cancelled) {
                setAvailability(Object.fromEntries(entries));
            }
        })().catch(() => {
            if (!cancelled) {
                setAvailability({});
            }
        });
        return () => {
            cancelled = true;
        };
    }, [controller.host, platform, state.provider, checkNonce]);

    const hasMissingPrerequisite = prerequisites.some(
        (item) => item.command && !item.automatic && availability?.[item.command] === false,
    );

    return (
        <section className="view prepare-view" aria-label="ALM4Dataverse setup">
            {hasMissingPrerequisite ? (
                <div className="card prereq-card">
                    <div className="side-card-heading">
                        <h2>Before you start</h2>
                        <div className="prereq-heading-meta">
                            <span className="pill">{platformLabel}</span>
                            <button type="button" className="link-button" onClick={() => setCheckNonce((value) => value + 1)}>
                                <RefreshIcon size={12} /> Check again
                            </button>
                        </div>
                    </div>
                    <ul className="requirements">
                        {prerequisites.map((item) => {
                            const available = item.command ? availability?.[item.command] : null;
                            const status = item.automatic ? "Automatic" : available === false ? "Missing" : available === true ? "Found" : null;
                            const tone = item.automatic ? "automatic" : available === false ? "missing" : available === true ? "found" : "";
                            const StatusIcon = item.automatic ? DownloadIcon : available === false ? AlertIcon : CheckIcon;
                            return (
                                <li key={item.label} className={tone}>
                                    <StatusIcon size={14} />
                                    <span className="requirement-copy">
                                        <strong>{item.label}</strong> {item.detail}
                                    </span>
                                    {status ? <span className={`requirement-status ${tone}`}>{status}</span> : null}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ) : null}

            <div className="prepare-grid">
                <div className="card main-card">
                    <section className="form-section">
                        <div className="section-heading">
                            <span className="step-number">1</span>
                            <div>
                                <h2>Choose the pipeline platform</h2>
                                <p className="muted">This decides which setup script and wizard you get.</p>
                            </div>
                        </div>
                        <ProviderChoice value={state.provider} disabled={state.isStarting} onChange={controller.setProvider} />
                    </section>

                    <section className="form-section">
                        <div className="section-heading">
                            <span className="step-number">2</span>
                            <div>
                                <h2>Choose the working folder</h2>
                                <p className="muted">
                                    Setup writes its configuration here. Use an empty folder for a new application, or the
                                    clone of an existing application repository.
                                </p>
                            </div>
                        </div>

                        <button type="button" className={`folder-picker${state.workingDirectory ? " has-path" : ""}`} onClick={() => void controller.chooseFolder()}>
                            <span className="folder-icon">
                                <FolderIcon size={20} />
                            </span>
                            <span className="folder-copy">
                                {state.workingDirectory ? (
                                    <>
                                        <span className="folder-label">Working folder</span>
                                        <code className="folder-path">{state.workingDirectory}</code>
                                    </>
                                ) : (
                                    <>
                                        <span className="folder-label">Select a folder</span>
                                        <span className="muted small">The setup script and its handshake are written here.</span>
                                    </>
                                )}
                            </span>
                            <span className="button subtle">{state.workingDirectory ? "Change" : "Browse"}</span>
                        </button>
                    </section>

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
                                <span>ALM4Dataverse shared ref</span>
                                <input
                                    value={state.ref}
                                    onChange={(event) => controller.setRef(event.target.value)}
                                    placeholder="Use the release default"
                                    autoComplete="off"
                                    spellCheck={false}
                                />
                                <small className="muted">Optional branch, tag or commit for the shared automation.</small>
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
                            ) : !state.workingDirectory ? (
                                <span className="muted">Choose a working folder to continue.</span>
                            ) : (
                                <span className="muted">
                                    <ShieldIcon size={14} /> The script is downloaded from the ALM4Dataverse release and verified
                                    before it runs.
                                </span>
                            )}
                        </div>
                        <button type="button" className="button primary large" disabled={!canStart} onClick={() => void controller.start()}>
                            <PlayIcon size={16} />
                            Start setup
                        </button>
                    </div>
                </div>

                <aside className="side-column">
                    <div className="card side-card">
                        <div className="notice warning">
                            <AlertIcon />
                            <div>
                                <strong>What setup can change</strong>
                                <p>
                                    The embedded wizard can create repositories, app registrations, secrets, environments and
                                    commits, and can add application users to Dataverse. Nothing is applied until you review and
                                    confirm inside the wizard.
                                </p>
                            </div>
                        </div>

                        <details className="how-it-works">
                            <summary>How it works</summary>
                            <ol>
                                <li>The tool starts a small .NET worker and asks it for the latest verified release.</li>
                                <li>The worker downloads the setup script, checks its SHA-256, and hosts it with the bundled PowerShell SDK.</li>
                                <li>Setup starts its local wizard. The tool embeds it and keeps it in view.</li>
                                <li>When you finish or cancel, the tool shows the outcome and next steps.</li>
                            </ol>
                        </details>

                        <p className="muted tiny">
                            Windows and Linux only. macOS is not supported by this tool. Keep the tool open while setup runs;
                            closing it stops the setup process.
                        </p>
                    </div>
                </aside>
            </div>
        </section>
    );
}
