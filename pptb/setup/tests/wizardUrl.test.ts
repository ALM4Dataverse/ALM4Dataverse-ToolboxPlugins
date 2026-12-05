import { describe, expect, it } from "vitest";
import { parseWizardUrl, redactWizardUrl, WizardUrlError } from "../src/api/wizardUrl";

const VALID = "http://127.0.0.1:39801/?token=196c59e1bbe944b6b1e1bc51611466cb";

describe("parseWizardUrl", () => {
    it("accepts the loopback URL printed by setup", () => {
        expect(parseWizardUrl(VALID)).toEqual({
            url: VALID,
            origin: "http://127.0.0.1:39801",
            port: 39801,
            token: "196c59e1bbe944b6b1e1bc51611466cb",
        });
    });

    it.each([
        ["https://127.0.0.1:39801/?token=196c59e1bbe944b6b1e1bc51611466cb", "http"],
        ["http://localhost:39801/?token=196c59e1bbe944b6b1e1bc51611466cb", "127.0.0.1"],
        ["http://example.com:39801/?token=196c59e1bbe944b6b1e1bc51611466cb", "127.0.0.1"],
        ["http://127.0.0.1/?token=196c59e1bbe944b6b1e1bc51611466cb", "port"],
        ["http://127.0.0.1:39801/", "token"],
        ["http://127.0.0.1:39801/?token=short", "token"],
        ["http://127.0.0.1:39801/setup?token=196c59e1bbe944b6b1e1bc51611466cb", "path"],
        ["http://127.0.0.1:39801/?token=196c59e1bbe944b6b1e1bc51611466cb#x", "fragment"],
        ["not a url", "valid"],
    ])("rejects %s", (value, message) => {
        expect(() => parseWizardUrl(value)).toThrow(WizardUrlError);
        expect(() => parseWizardUrl(value)).toThrow(new RegExp(message, "i"));
    });
});

describe("redactWizardUrl", () => {
    it("removes the token", () => {
        expect(redactWizardUrl(VALID)).toBe("http://127.0.0.1:39801/?token=REDACTED");
    });

    it("never echoes an unparseable value", () => {
        expect(redactWizardUrl("secret")).toBe("REDACTED");
    });
});
