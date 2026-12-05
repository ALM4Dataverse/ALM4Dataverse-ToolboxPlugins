import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Host } from "../src/api/pptb";
import { initialState } from "../src/state/setupReducer";
import type { SetupController } from "../src/state/useSetupController";
import { repositoryTarget } from "../src/state/targets";
import type { RepositorySummary } from "../src/types";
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
        checkCommand: vi.fn().mockResolvedValue(true),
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
        setRef: vi.fn(),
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
    it("launches a saved repository target directly", () => {
        const controller = createController();
        render(<PrepareView controller={controller} />);

        expect(screen.getByText("Saved setups")).toBeInTheDocument();
        expect(screen.getAllByText("ALM4Dataverse/ALM4Dataverse").length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole("button", { name: "Start" }));

        expect(controller.launchTarget).toHaveBeenCalledWith(controller.state.savedTargets[0]);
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
});
