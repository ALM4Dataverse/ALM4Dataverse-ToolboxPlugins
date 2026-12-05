export interface WizardTarget {
    url: string;
    origin: string;
    port: number;
    token: string;
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export class WizardUrlError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "WizardUrlError";
    }
}

/**
 * Accepts only the loopback URL printed by the ALM4Dataverse setup host.
 * Anything else must never reach the embedded browser.
 */
export function parseWizardUrl(raw: string): WizardTarget {
    const value = raw.trim();
    if (!value) {
        throw new WizardUrlError("The setup URL is empty.");
    }
    if (value.length > 512) {
        throw new WizardUrlError("The setup URL is too long.");
    }

    let parsed: URL;
    try {
        parsed = new URL(value);
    } catch {
        throw new WizardUrlError("The setup URL is not a valid URL.");
    }

    if (parsed.protocol !== "http:") {
        throw new WizardUrlError("The setup URL must use http on the loopback interface.");
    }
    if (parsed.hostname !== "127.0.0.1") {
        throw new WizardUrlError("The setup URL must point at 127.0.0.1.");
    }
    if (!parsed.port) {
        throw new WizardUrlError("The setup URL must include an explicit port.");
    }
    const port = Number(parsed.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new WizardUrlError("The setup URL has an invalid port.");
    }
    if (parsed.pathname !== "/" && parsed.pathname !== "") {
        throw new WizardUrlError("The setup URL has an unexpected path.");
    }
    if (parsed.hash) {
        throw new WizardUrlError("The setup URL must not include a fragment.");
    }

    const token = parsed.searchParams.get("token") ?? "";
    if (!TOKEN_PATTERN.test(token)) {
        throw new WizardUrlError("The setup URL is missing a valid token.");
    }

    return {
        url: `http://127.0.0.1:${port}/?token=${encodeURIComponent(token)}`,
        origin: `http://127.0.0.1:${port}`,
        port,
        token,
    };
}

export function redactWizardUrl(raw: string): string {
    try {
        const parsed = new URL(raw);
        if (parsed.searchParams.has("token")) {
            parsed.searchParams.set("token", "REDACTED");
        }
        return parsed.toString();
    } catch {
        return "REDACTED";
    }
}
