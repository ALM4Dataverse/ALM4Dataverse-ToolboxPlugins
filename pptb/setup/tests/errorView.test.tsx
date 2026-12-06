import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SetupController } from "../src/state/useSetupController";
import { initialState } from "../src/state/setupReducer";
import { ErrorView } from "../src/views/ErrorView";

afterEach(cleanup);

describe("ErrorView", () => {
    it("shows failed setup output and includes it in copied diagnostics", () => {
        const output = [
            "[err] Git push failed.",
            "[err] Branch protection requires a pull request.",
        ];
        const copyText = vi.fn();
        const controller = {
            state: {
                ...initialState,
                phase: "error",
                error: "Setup exited before it started its local wizard (exit code 1).",
                status: {
                    running: false,
                    exitCode: 1,
                    url: null,
                    workingDirectory: "/tmp/target",
                    setupVersion: "1.2.0",
                    provider: "github",
                    scriptPath: "/tmp/setup-github.ps1",
                    launcherMode: "Full",
                    launcherResult: null,
                    lastError: "Git push failed.",
                    output,
                    handshake: null,
                },
            },
            host: { kind: "desktop" },
            copyText,
        } as unknown as SetupController;

        render(<ErrorView controller={controller} />);

        expect(screen.getByText(
            (_content, element) => element?.tagName === "PRE" && element.textContent === output.join("\n"),
        )).toBeInTheDocument();
        expect(screen.queryByText("Manual fallback")).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Copy diagnostics" }));

        expect(copyText).toHaveBeenCalledWith(expect.stringContaining(output.join("\n")));
    });
});
