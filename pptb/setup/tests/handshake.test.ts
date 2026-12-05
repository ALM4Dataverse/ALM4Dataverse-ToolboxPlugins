import { describe, expect, it } from "vitest";
import example from "../../../contracts/setup-host.example.json";
import {
    handshakePath,
    isHandshakeStale,
    isHandshakeUsable,
    parseHandshake,
    readHandshake,
} from "../src/api/handshake";

function fixture(overrides: Record<string, unknown> = {}) {
    return JSON.parse(JSON.stringify({ ...example, ...overrides })) as unknown;
}

describe("parseHandshake", () => {
    it("accepts the contract example", () => {
        const handshake = parseHandshake(fixture());
        expect(handshake.provider).toBe("github");
        expect(handshake.port).toBe(17887);
        expect(handshake.url).toContain("token=exampleTokenValue0123456789abcd");
    });

    it("rejects an unknown schema version", () => {
        expect(() => parseHandshake(fixture({ schemaVersion: 2 }))).toThrow(/schema version/i);
    });

    it("rejects a foreign product", () => {
        expect(() => parseHandshake(fixture({ product: "Other" }))).toThrow(/ALM4Dataverse/);
    });

    it("rejects a token that does not match the URL", () => {
        expect(() => parseHandshake(fixture({ token: "differentTokenValue0123456789" }))).toThrow(/token/i);
    });

    it("rejects a port that does not match the URL", () => {
        expect(() => parseHandshake(fixture({ port: 17888 }))).toThrow(/port/i);
    });

    it("rejects a non-loopback URL", () => {
        expect(() =>
            parseHandshake(
                fixture({
                    url: "http://example.com:17887/?token=exampleTokenValue0123456789abcd",
                }),
            ),
        ).toThrow(/127\.0\.0\.1/);
    });

    it("allows an empty URL and token after setup finishes", () => {
        const handshake = parseHandshake(fixture({ finished: true, url: "", token: "" }));
        expect(handshake.finished).toBe(true);
        expect(handshake.url).toBe("");
    });

    it("rejects an invalid result repository URL", () => {
        expect(() =>
            parseHandshake(
                fixture({
                    finished: true,
                    url: "",
                    token: "",
                    result: { repositoryUrl: "javascript:alert(1)", provider: "github", applied: true, summary: null },
                }),
            ),
        ).toThrow(/http/i);
    });
});

describe("freshness", () => {
    const updated = Date.parse("2026-01-01T09:00:05Z");

    it("is fresh within the maximum age", () => {
        const handshake = parseHandshake(fixture({ updatedAt: new Date(updated).toISOString() }));
        expect(isHandshakeStale(handshake, updated + 10_000)).toBe(false);
        expect(isHandshakeUsable(handshake, updated + 10_000)).toBe(true);
    });

    it("is stale after the maximum age", () => {
        const handshake = parseHandshake(fixture({ updatedAt: new Date(updated).toISOString() }));
        expect(isHandshakeStale(handshake, updated + 60_000)).toBe(true);
        expect(isHandshakeUsable(handshake, updated + 60_000)).toBe(false);
    });

    it("is never usable after it finishes", () => {
        const handshake = parseHandshake(
            fixture({ updatedAt: new Date(updated).toISOString(), finished: true, url: "", token: "" }),
        );
        expect(isHandshakeUsable(handshake, updated + 1_000)).toBe(false);
    });

    it("is not usable when setup runs in a forwarded container", () => {
        const handshake = parseHandshake(
            fixture({ updatedAt: new Date(updated).toISOString(), browserAccess: "DevContainer" }),
        );
        expect(isHandshakeUsable(handshake, updated + 1_000)).toBe(false);
    });
});

describe("readHandshake", () => {
    it("reads and validates a handshake from the working folder", async () => {
        const fileSystem = {
            exists: async () => true,
            readText: async () => JSON.stringify(fixture()),
        };
        const result = await readHandshake(fileSystem, "C:\\src\\contoso");
        expect(result.handshake?.provider).toBe("github");
        expect(result.error).toBeNull();
        expect(result.path).toBe("C:\\src\\contoso\\.alm4dataverse\\setup-host.json");
    });

    it("returns no handshake when the file is absent", async () => {
        const fileSystem = {
            exists: async () => false,
            readText: async () => "",
        };
        const result = await readHandshake(fileSystem, "/home/rob/src/contoso");
        expect(result.handshake).toBeNull();
        expect(result.error).toBeNull();
        expect(result.path).toBe("/home/rob/src/contoso/.alm4dataverse/setup-host.json");
    });

    it("reports an error for invalid JSON", async () => {
        const fileSystem = {
            exists: async () => true,
            readText: async () => "{",
        };
        const result = await readHandshake(fileSystem, "/tmp/alm");
        expect(result.handshake).toBeNull();
        expect(result.error).toBeTruthy();
    });
});

describe("handshakePath", () => {
    it("uses the platform separator", () => {
        expect(handshakePath("C:\\src\\contoso\\")).toBe("C:\\src\\contoso\\.alm4dataverse\\setup-host.json");
        expect(handshakePath("/home/rob/contoso/")).toBe("/home/rob/contoso/.alm4dataverse/setup-host.json");
    });
});
