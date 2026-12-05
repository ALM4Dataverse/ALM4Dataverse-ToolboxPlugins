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

    if (provider === "github") {
        return windows
            ? [
                  { text: "Git must be installed and on PATH." },
                  { text: "The GitHub CLI is downloaded automatically if it is missing.", automatic: true },
              ]
            : [{ text: "Git and the GitHub CLI (gh) must be installed and on PATH." }];
    }

    return [
        {
            text: windows ? "Git is downloaded automatically if it is missing." : "Git must be installed and on PATH.",
            automatic: windows,
        },
    ];
}
