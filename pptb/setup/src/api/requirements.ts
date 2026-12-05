import type { Provider } from "../types";
import type { PlatformOs } from "./platform";

export type PrerequisiteCommand = "git" | "gh";

export interface Prerequisite {
    label: string;
    detail: string;
    command?: PrerequisiteCommand;
    automatic?: boolean;
}

export function getPrerequisites(provider: Provider, platform: PlatformOs): Prerequisite[] {
    if (platform === "macos") {
        return [{ label: "Platform", detail: "This tool runs on Windows and Linux. macOS is not supported." }];
    }

    const windows = platform === "windows";

    if (provider === "github") {
        return windows
            ? [
                  { label: "Git", detail: "must be installed and on PATH.", command: "git" },
                  { label: "GitHub CLI", detail: "is downloaded automatically if it is missing.", automatic: true },
              ]
            : [
                  { label: "Git", detail: "must be installed and on PATH.", command: "git" },
                  { label: "GitHub CLI", detail: "must be installed and on PATH.", command: "gh" },
              ];
    }

    return [
        windows
            ? { label: "Git", detail: "is downloaded automatically if it is missing.", automatic: true }
            : { label: "Git", detail: "must be installed and on PATH.", command: "git" },
    ];
}

export function commandIsAvailable(command: PrerequisiteCommand, output: string): boolean {
    const text = output.toLowerCase();
    return command === "git" ? text.includes("git version") : text.includes("gh version");
}
