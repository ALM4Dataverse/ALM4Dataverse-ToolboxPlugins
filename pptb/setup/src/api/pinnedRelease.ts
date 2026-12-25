import pinned from "../../pinned-release.json";
import type { Provider, ReleaseInfo } from "../types";

export interface PinnedReleaseAsset {
    name: string;
    sha256: string;
}

export interface PinnedRelease {
    tag: string;
    version: string;
    assets: Record<Provider, PinnedReleaseAsset>;
}

export const PINNED_RELEASE = pinned as PinnedRelease;

export const RELEASE_DOWNLOAD_PREFIX = "https://github.com/ALM4Dataverse/ALM4Dataverse/releases/download/";

export function pinnedReleaseFor(provider: Provider): ReleaseInfo {
    const asset = PINNED_RELEASE.assets[provider];
    return {
        version: PINNED_RELEASE.version,
        tag: PINNED_RELEASE.tag,
        provider,
        assetName: asset.name,
        assetUrl: `${RELEASE_DOWNLOAD_PREFIX}${PINNED_RELEASE.tag}/${asset.name}`,
        sha256: asset.sha256,
        publishedAt: null,
    };
}

/** Links to the documentation for the pinned release, so it matches the setup that runs. */
export function documentationUrl(page: string): string {
    return `https://alm4dataverse.github.io/${PINNED_RELEASE.tag}/${page}`;
}

export const SETUP_GUIDE_URL = documentationUrl("setup/automated-setup/");
export const DASHBOARD_GUIDE_URL = documentationUrl("setup/project-dashboard/");
