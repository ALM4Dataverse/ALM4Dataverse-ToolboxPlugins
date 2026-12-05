import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Host } from "../src/api/pptb";
import { initialState } from "../src/state/setupReducer";
import type { SetupController } from "../src/state/useSetupController";
import { PrepareView } from "../src/views/PrepareView";

afterEach(cleanup);

function createController(checkCommand: Host["checkCommand"]): SetupController {
    const host = {
        isDesktop: true,
        checkCommand,
    } as Host;
    return {
        state: { ...initialState, workingDirectory: "/tmp/alm4d-test" },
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

describe("PrepareView prerequisites", () => {
    it("hides the panel when Git and GitHub CLI are available", async () => {
        render(<PrepareView controller={createController(vi.fn().mockResolvedValue(true))} />);

        await waitFor(() => expect(screen.queryByText("Before you start")).not.toBeInTheDocument());
    });

    it("lists Git and GitHub CLI separately when they are missing", async () => {
        const checkCommand = vi.fn(async (command: "git" | "gh") => command === "gh");
        render(<PrepareView controller={createController(checkCommand)} />);

        expect(await screen.findByText("Before you start")).toBeInTheDocument();
        expect(screen.getByText("Git")).toBeInTheDocument();
        expect(screen.getByText("GitHub CLI")).toBeInTheDocument();
        expect(screen.getByText("Missing")).toBeInTheDocument();
        expect(screen.getByText("Found")).toBeInTheDocument();
    });
});
