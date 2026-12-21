import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Host } from "../src/api/pptb";
import { initialState } from "../src/state/setupReducer";
import type { SetupController } from "../src/state/useSetupController";
import { repositoryTarget } from "../src/state/targets";
import type { RepositorySummary } from "../src/types";
import { PINNED_RELEASE } from "../src/api/pinnedRelease";
import { PrepareView } from "../src/views/PrepareView";

afterEach(cleanup);

const repository: RepositorySummary = {
    id: "ALM4Dataverse/ALM4Dataverse",
    name: "ALM4Dataverse/ALM4Dataverse",
    organization: null,
    project: null,
    repository: "ALM4Dataverse",
    defaultBranch: "main",
};

function createController(): SetupController {
    const host = {
        isDesktop: true,
    } as unknown as Host;
    return {
        state: {
            ...initialState,
            targetKind: "repository",
            savedTargets: [repositoryTarget("github", repository, true)],
            repositoryList: {
                schemaVersion: 1,
                product: "ALM4Dataverse",
                operation: "ListRepositories",
                provider: "github",
                signedIn: true,
                account: "rnwood",
                repositories: [repository],
                error: null,
            },
        },
        host,
        setProvider: vi.fn(),
        setTargetKind: vi.fn(),
        setRepository: vi.fn(),
        chooseFolder: vi.fn(),
        setTenantId: vi.fn(),
        setPort: vi.fn(),
        loadRepositories: vi.fn(),
        signIn: vi.fn(),
        start: vi.fn(),
        launchTarget: vi.fn(),
        toggleFavorite: vi.fn(),
        removeTarget: vi.fn(),
    } as unknown as SetupController;
}

describe("PrepareView saved targets", () => {
    it("leaves command prerequisite checks to the selected setup release", () => {
        render(<PrepareView controller={createController()} />);

        expect(screen.queryByText("Before you start")).not.toBeInTheDocument();
    });

    it("shows only user-installed prerequisites without blocking Start", () => {
        const controller = createController();
        controller.state.selectedRepository = repository;
        controller.state.prerequisiteCheck = {
            schemaVersion: 1,
            product: "ALM4Dataverse",
            operation: "CheckPrerequisites",
            provider: "github",
            setupVersion: "1.2.0",
            setupReleaseTag: "v1.2.0",
            prerequisites: [
                { id: "git", name: "Git", command: "git", present: false, setupWillInstall: false },
                { id: "gh", name: "GitHub CLI", command: "gh", present: false, setupWillInstall: true },
            ],
        };
        render(<PrepareView controller={controller} />);

        expect(screen.getByText("Git (git)")).toBeInTheDocument();
        expect(screen.getByText("Missing")).toBeInTheDocument();
        expect(screen.queryByText("GitHub CLI (gh)")).not.toBeInTheDocument();

        const startButton = screen.getByRole("button", { name: "Start setup" });
        expect(startButton).toBeEnabled();
        fireEvent.click(startButton);
        expect(controller.start).toHaveBeenCalled();
    });

    it("omits Git when the selected setup release installs it automatically", () => {
        const controller = createController();
        controller.state.provider = "azdo";
        controller.state.selectedRepository = repository;
        controller.state.prerequisiteCheck = {
            schemaVersion: 1,
            product: "ALM4Dataverse",
            operation: "CheckPrerequisites",
            provider: "azdo",
            setupVersion: "1.2.0",
            setupReleaseTag: "v1.2.0",
            prerequisites: [
                { id: "git", name: "Git", command: "git", present: false, setupWillInstall: true },
            ],
        };
        render(<PrepareView controller={controller} />);

        expect(screen.queryByText("Git (git)")).not.toBeInTheDocument();
        expect(screen.queryByText("Setup prerequisites")).not.toBeInTheDocument();
    });

    it("launches a saved repository target directly", () => {
        const controller = createController();
        render(<PrepareView controller={controller} />);

        expect(screen.getByText("Saved setups")).toBeInTheDocument();
        expect(screen.getAllByText("ALM4Dataverse/ALM4Dataverse").length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole("button", { name: "Setup" }));

        expect(controller.launchTarget).toHaveBeenCalledWith(controller.state.savedTargets[0]);
    });

    it("offers a dashboard action for saved targets", () => {
        const controller = createController();
        controller.state.selectedRepository = repository;
        render(<PrepareView controller={controller} />);

        const dashboardButtons = screen.getAllByRole("button", { name: "Dashboard" });
        expect(dashboardButtons).toHaveLength(1);
        fireEvent.click(dashboardButtons[0]!);
        expect(controller.launchTarget).toHaveBeenCalledWith(controller.state.savedTargets[0], "dashboard");

        fireEvent.click(screen.getByRole("button", { name: "Open dashboard" }));
        expect(controller.start).toHaveBeenCalledWith(undefined, "dashboard");
    });

    it("disables the dashboard action for a new-repository target", () => {
        const controller = createController();
        controller.state.targetKind = "newRepository";
        render(<PrepareView controller={controller} />);

        const dashboardButton = screen.getByRole("button", { name: "Open dashboard" });
        expect(dashboardButton).toBeDisabled();
        fireEvent.click(dashboardButton);
        expect(controller.start).not.toHaveBeenCalled();
    });

    it("shows the signed-in repository list on the default remote tab", () => {
        const controller = createController();
        render(<PrepareView controller={controller} />);

        expect(screen.getByText("Connected as rnwood")).toBeInTheDocument();
        expect(screen.getByRole("option", { name: /ALM4Dataverse\/ALM4Dataverse/ })).toBeInTheDocument();
    });

    it("offers sign-in when no provider account is connected", () => {
        const controller = createController();
        controller.state.repositoryList = {
            schemaVersion: 1,
            product: "ALM4Dataverse",
            operation: "ListRepositories",
            provider: "github",
            signedIn: false,
            account: null,
            repositories: [],
            error: null,
        };
        render(<PrepareView controller={controller} />);

        fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

        expect(controller.signIn).toHaveBeenCalled();
    });

    it("shows the pinned release in a single-option version selector without custom repository controls", () => {
        const controller = createController();
        controller.state.provider = "azdo";
        render(<PrepareView controller={controller} />);

        expect(screen.getByRole("heading", { name: "ALM4Dataverse version" })).toBeInTheDocument();
        const versionSelect = screen.getByRole("combobox", { name: "Version" });
        expect(versionSelect).toHaveValue(PINNED_RELEASE.tag);
        expect(versionSelect.querySelectorAll("option")).toHaveLength(1);
        expect(screen.getByText(new RegExp(`This version of the tool can install ALM4Dataverse version ${PINNED_RELEASE.version.replace(/\./g, "\\.")} only`))).toBeInTheDocument();
        expect(screen.queryByRole("checkbox", { name: "Use a custom repo" })).not.toBeInTheDocument();
        expect(screen.queryByRole("textbox", { name: "Repository" })).not.toBeInTheDocument();
        expect(screen.queryByText("Advanced options")).not.toBeInTheDocument();
    });

    it("offers a new repository target with permission guidance", () => {
        const controller = createController();
        controller.state.targetKind = "newRepository";
        render(<PrepareView controller={controller} />);

        expect(screen.getByRole("tab", { name: /New repository/ })).toHaveAttribute("aria-selected", "true");
        expect(screen.getByText(/Creating a new repository requires permission/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Start setup" })).toBeEnabled();
    });

    it.each([
        ["createSharedRepository", /Create shared repository/, /creates and seeds a shared ALM4Dataverse repository copy/],
        ["updateSharedRepository", /Update shared repository/, /updates an existing shared ALM4Dataverse repository copy/],
    ] as const)("offers %s without requiring an application repository", (targetKind, tabName, guidance) => {
        const controller = createController();
        controller.state.targetKind = targetKind;
        render(<PrepareView controller={controller} />);

        expect(screen.getByRole("tab", { name: tabName })).toHaveAttribute("aria-selected", "true");
        expect(screen.getByText(guidance)).toBeInTheDocument();
        expect(screen.getByText(/Setup will open the shared repository workflow/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Start setup" })).toBeEnabled();
        expect(screen.getByRole("button", { name: "Open dashboard" })).toBeDisabled();
    });

    it("labels the selected folder as the project folder", () => {
        const controller = createController();
        controller.state.targetKind = "folder";
        controller.state.workingDirectory = "C:\\projects\\contoso";
        render(<PrepareView controller={controller} />);

        expect(screen.getByText("Project folder")).toBeInTheDocument();
        expect(screen.queryByText("Working folder")).not.toBeInTheDocument();
    });
});
