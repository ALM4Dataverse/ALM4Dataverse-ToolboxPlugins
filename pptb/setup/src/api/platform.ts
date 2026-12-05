export type PlatformOs = "windows" | "linux" | "macos";

function platformName(): string {
    const navigatorWithHints = navigator as Navigator & {
        userAgentData?: { platform?: string };
    };
    return navigatorWithHints.userAgentData?.platform ?? navigator.platform;
}

export function getPlatformOs(): PlatformOs {
    const platform = platformName();
    if (/win/i.test(platform)) {
        return "windows";
    }
    if (/mac/i.test(platform)) {
        return "macos";
    }
    return "linux";
}

export function isMacOs(): boolean {
    return getPlatformOs() === "macos";
}
