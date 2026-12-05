import { afterEach, describe, expect, it, vi } from "vitest";
import { createWizardBridge, parseWizardMessage } from "../src/api/wizardBridge";

const ORIGIN = "http://127.0.0.1:17887";

function message(overrides: Record<string, unknown>) {
    return {
        source: "alm4dataverse-setup",
        version: 1,
        ...overrides,
    };
}

describe("parseWizardMessage", () => {
    it("accepts an external link", () => {
        expect(parseWizardMessage(message({ type: "open-url", url: "https://github.com/ALM4Dataverse" }))).toEqual({
            type: "open-url",
            url: "https://github.com/ALM4Dataverse",
        });
    });

    it("accepts state without optional fields", () => {
        expect(parseWizardMessage(message({ type: "state", state: { finished: false } }))).toEqual({
            type: "state",
            state: { finished: false },
        });
    });

    it("accepts empty optional state fields", () => {
        expect(
            parseWizardMessage(
                message({ type: "state", state: { finished: false, provider: "github", section: "", title: "", repository: "" } }),
            ),
        ).toEqual({
            type: "state",
            state: { finished: false, provider: "github", section: "", title: "", repository: "" },
        });
    });

    it("accepts a finished result", () => {
        const parsed = parseWizardMessage(
            message({
                type: "finished",
                result: {
                    repositoryUrl: "https://github.com/contoso/app",
                    provider: "github",
                    applied: true,
                    summary: "Applied 12 changes.",
                },
            }),
        );
        expect(parsed.type).toBe("finished");
        if (parsed.type === "finished") {
            expect(parsed.result.applied).toBe(true);
        }
    });

    it.each([
        [{ source: "other", version: 1, type: "heartbeat", at: new Date().toISOString() }, /source/i],
        [{ source: "alm4dataverse-setup", version: 2, type: "heartbeat", at: new Date().toISOString() }, /version/i],
        [message({ type: "open-url", url: "javascript:alert(1)" }), /http/i],
        [message({ type: "open-url", url: "https://user:secret@example.com/" }), /credentials/i],
        [message({ type: "heartbeat", at: "not-a-date" }), /heartbeat/i],
        [message({ type: "copy", text: "x".repeat(200_001) }), /text/i],
        [message({ type: "unknown" }), /type/i],
    ])("rejects invalid messages", (value, expected) => {
        expect(() => parseWizardMessage(value)).toThrow(expected);
    });
});

describe("createWizardBridge", () => {
    afterEach(() => {
        document.body.innerHTML = "";
        vi.restoreAllMocks();
    });

    function setup() {
        const iframe = document.createElement("iframe");
        iframe.src = `${ORIGIN}/?token=exampleTokenValue0123456789abcd`;
        document.body.appendChild(iframe);
        return iframe;
    }

    it("handles a message from the embedded wizard origin", () => {
        const iframe = setup();
        const onMessage = vi.fn();
        const bridge = createWizardBridge({ iframe, origin: ORIGIN, onMessage });

        window.dispatchEvent(
            new MessageEvent("message", {
                data: message({ type: "heartbeat", at: new Date().toISOString() }),
                origin: ORIGIN,
                source: iframe.contentWindow as Window,
            }),
        );

        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "heartbeat" }));
        bridge.dispose();
    });

    it("ignores messages from another origin", () => {
        const iframe = setup();
        const onMessage = vi.fn();
        const bridge = createWizardBridge({ iframe, origin: ORIGIN, onMessage });

        window.dispatchEvent(
            new MessageEvent("message", {
                data: message({ type: "heartbeat", at: new Date().toISOString() }),
                origin: "http://127.0.0.1:9999",
                source: iframe.contentWindow as Window,
            }),
        );

        expect(onMessage).not.toHaveBeenCalled();
        bridge.dispose();
    });

    it("reports an invalid message from the right origin", () => {
        const iframe = setup();
        const onInvalid = vi.fn();
        const bridge = createWizardBridge({ iframe, origin: ORIGIN, onMessage: vi.fn(), onInvalid });

        window.dispatchEvent(
            new MessageEvent("message", {
                data: { source: "alm4dataverse-setup", version: 1, type: "open-url", url: "javascript:alert(1)" },
                origin: ORIGIN,
                source: iframe.contentWindow as Window,
            }),
        );

        expect(onInvalid).toHaveBeenCalled();
        bridge.dispose();
    });

    it("posts the theme to the exact origin", () => {
        const iframe = setup();
        const postMessage = vi.spyOn(iframe.contentWindow as Window, "postMessage");
        const bridge = createWizardBridge({ iframe, origin: ORIGIN, onMessage: vi.fn() });

        bridge.postTheme("dark");

        expect(postMessage).toHaveBeenCalledWith(
            { source: "pptb-alm4dataverse-setup", version: 1, type: "theme", theme: "dark" },
            ORIGIN,
        );
        bridge.dispose();
    });
});
