import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DASHBOARD_GUIDE_URL, PINNED_RELEASE, SETUP_GUIDE_URL } from "../src/api/pinnedRelease";
import { Checklist } from "../src/components/Checklist";

describe("Checklist", () => {
    it.each(["github", "azdo"] as const)("lists the first release in order for %s and links to the pinned documentation", (provider) => {
        const onOpen = vi.fn<(url: string) => void>();
        const { container } = render(<Checklist provider={provider} repositoryUrl={null} onOpen={onOpen} />);
        const titles = [...container.querySelectorAll("strong")].map((title) => title.textContent);

        expect(titles.slice(1)).toEqual([
            "Get connections ready in each environment",
            "Run EXPORT",
            "Check the first BUILD",
            "Deploy to test",
            "Add approvers for production",
            "Agree how your team will work",
        ]);
        screen.getAllByRole("button").forEach((button) => button.click());
        expect(onOpen).toHaveBeenCalledTimes(titles.length);
        onOpen.mock.calls.forEach(([url]) => {
            expect(url).toMatch(new RegExp(`^https://alm4dataverse\\.github\\.io/${PINNED_RELEASE.tag}/[a-z/-]+/(#[a-z-]+)?$`));
        });
    });

    it("opens separate setup and dashboard guides", () => {
        expect(SETUP_GUIDE_URL).toMatch(/\/setup\/automated-setup\/$/);
        expect(DASHBOARD_GUIDE_URL).toMatch(/\/setup\/project-dashboard\/$/);
    });
});
