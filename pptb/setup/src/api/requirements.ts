import type { Provider } from "../types";
import type { PlatformOs } from "./platform";

export interface Prerequisite {
    text: string;
    automatic?: boolean;
}

export function getPrerequisites(provider: Provider, platform: PlatformOs): Prerequisite[] {
    if (platform === "macos") {
        return [{ text: "This tool runs on Windows and Linux. macOS is not supported." }];
    }

    const windows = platform === "windows";
    const prerequisites: Prerequisite[] = [
        { text: "Power Platform ToolBox Desktop" },
        { text: ".NET 8 runtime or later" },
    ];

    if (provider === "github") {
        if (windows) {
            prerequisites.push(
                { text: "Git must be installed and on PATH." },
                { text: "The GitHub CLI is downloaded automatically if it is missing.", automatic: true },
            );
        } else {
            prerequisites.push({ text: "Git and the GitHub CLI (gh) must be installed and on PATH." });
        }
    } else {
        prerequisites.push({
            text: windows ? "Git is downloaded automatically if it is missing." : "Git must be installed and on PATH.",
            automatic: windows,
        });
    }

    prerequisites.push(
        { text: "A development Dataverse environment and a non-production deployment target." },
        {
            text:
                provider === "github"
                    ? "Permission to configure the GitHub repository, Actions, environments and secrets."
                    : "Project or collection administrator rights for the Azure DevOps organization.",
        },
        { text: "Permission to create Entra app registrations and add application users to Dataverse." },
        { text: "Network access to the provider, Microsoft sign-in and Dataverse services." },
        { text: "Setup downloads its PowerShell modules automatically on first run.", automatic: true },
    );

    return prerequisites;
}
