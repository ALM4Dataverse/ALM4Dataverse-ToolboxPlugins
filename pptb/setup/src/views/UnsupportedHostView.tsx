import type { Host } from "../api/pptb";
import { AlertIcon, ExternalIcon, GearIcon } from "../components/Icons";

export interface UnsupportedHostViewProps {
    host: Host;
}

export function UnsupportedHostView({ host }: UnsupportedHostViewProps) {
    const isVsCode = host.kind === "vscode";
    return (
        <main className="unsupported-host">
            <div className="unsupported-card">
                <span className="unsupported-mark" aria-hidden>
                    <GearIcon size={30} />
                </span>
                <div className="eyebrow">Desktop required</div>
                <h1>{isVsCode ? "This tool runs in Power Platform ToolBox Desktop" : "Open this tool in Power Platform ToolBox Desktop"}</h1>
                <p>
                    ALM4Dataverse Setup hosts the PowerShell setup script in a native .NET worker and embeds the
                    wizard on the loopback interface. Both capabilities are available only in the Desktop app.
                </p>
                <div className="notice info">
                    <AlertIcon size={16} />
                    <span>
                        The VS Code extension and a normal browser can show this page, but they cannot start or embed the
                        setup host.
                    </span>
                </div>
                <div className="unsupported-actions">
                    <a className="button primary" href="https://www.powerplatformtoolbox.com/" target="_blank" rel="noreferrer noopener">
                        Get Power Platform ToolBox <ExternalIcon size={14} />
                    </a>
                    {host.isAvailable ? (
                        <button type="button" className="button subtle" onClick={() => void host.openExternal("https://www.powerplatformtoolbox.com/")}>
                            Open download page
                        </button>
                    ) : null}
                </div>
            </div>
        </main>
    );
}
