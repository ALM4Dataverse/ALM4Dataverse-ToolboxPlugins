import { describe, expect, it } from "vitest";
import { PINNED_RELEASE, pinnedReleaseFor } from "../src/api/pinnedRelease";

describe("pinned release", () => {
    it("embeds a stable tag, matching version and both provider digests", () => {
        expect(PINNED_RELEASE.tag).toBe(`v${PINNED_RELEASE.version}`);
        expect(PINNED_RELEASE.assets.github.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(PINNED_RELEASE.assets.azdo.sha256).toMatch(/^[0-9a-f]{64}$/);
    });

    it.each(["github", "azdo"] as const)("builds the %s release from the pinned tag", (provider) => {
        const release = pinnedReleaseFor(provider);

        expect(release.version).toBe(PINNED_RELEASE.version);
        expect(release.tag).toBe(PINNED_RELEASE.tag);
        expect(release.assetUrl).toContain(`/releases/download/${PINNED_RELEASE.tag}/${release.assetName}`);
        expect(release.sha256).toBe(PINNED_RELEASE.assets[provider].sha256);
    });
});
