import { describe, expect, it } from "vitest";
import {
    buildDownloadCommand,
    buildManualSetupCommand,
    quotePowerShellLiteral,
    validatePort,
    validateRef,
    validateTenantId,
} from "../src/commands/setupCommand";

describe("quotePowerShellLiteral", () => {
    it("wraps a value in single quotes", () => {
        expect(quotePowerShellLiteral("C:\\src\\contoso")).toBe("'C:\\src\\contoso'");
    });

    it("doubles embedded single quotes", () => {
        expect(quotePowerShellLiteral("C:\\O'Brien\\src")).toBe("'C:\\O''Brien\\src'");
    });

    it("rejects control characters", () => {
        expect(() => quotePowerShellLiteral("line\nbreak")).toThrow(/characters/);
    });
});

describe("validateTenantId", () => {
    it("allows an empty value", () => {
        expect(validateTenantId("")).toBe("");
    });

    it("allows a GUID", () => {
        expect(validateTenantId(" 00000000-0000-0000-0000-000000000001 ")).toBe("00000000-0000-0000-0000-000000000001");
    });

    it("allows a domain", () => {
        expect(validateTenantId("contoso.onmicrosoft.com")).toBe("contoso.onmicrosoft.com");
    });

    it.each(["contoso", "'; Start-Process calc; '", "contoso..com", "a".repeat(254)])("rejects %s", (value) => {
        expect(() => validateTenantId(value)).toThrow();
    });
});

describe("validateRef", () => {
    it("allows a branch, tag or commit", () => {
        expect(validateRef("release/v1.2.3")).toBe("release/v1.2.3");
        expect(validateRef("v1.26.1")).toBe("v1.26.1");
        expect(validateRef("0123456789abcdef")).toBe("0123456789abcdef");
    });

    it.each(["-NoBrowser", "release/../main", "main@{1}", "main/", "main.", "has space"])("rejects %s", (value) => {
        expect(() => validateRef(value)).toThrow();
    });
});

describe("validatePort", () => {
    it("treats empty values as automatic", () => {
        expect(validatePort(null)).toBeUndefined();
        expect(validatePort(undefined)).toBeUndefined();
        expect(validatePort(0)).toBeUndefined();
    });

    it("accepts a valid port", () => {
        expect(validatePort(17887)).toBe(17887);
    });

    it.each([1, 1023, 65536, 1.5])("rejects %s", (value) => {
        expect(() => validatePort(value)).toThrow();
    });
});

describe("buildManualSetupCommand", () => {
    it("builds the GitHub command", () => {
        expect(
            buildManualSetupCommand({
                provider: "github",
                workingDirectory: "C:\\src\\contoso",
            }),
        ).toBe("Set-Location -LiteralPath 'C:\\src\\contoso'; & \".\\setup-github.ps1\" -NoBrowser");
    });

    it("adds tenant, ref and port with safe quoting", () => {
        expect(
            buildManualSetupCommand({
                provider: "azdo",
                workingDirectory: "/home/rob/O'Brien",
                tenantId: "contoso.onmicrosoft.com",
                ref: "release/v1.2.3",
                port: 17887,
            }),
        ).toBe(
            "Set-Location -LiteralPath '/home/rob/O''Brien'; & \"./setup-azdo.ps1\" -NoBrowser -Port 17887 -TenantId 'contoso.onmicrosoft.com' -ALM4DataverseRef 'release/v1.2.3'",
        );
    });

    it("adds the dashboard switch to a manual dashboard command", () => {
        expect(
            buildManualSetupCommand({
                provider: "github",
                workingDirectory: "C:\\src\\contoso",
                dashboard: true,
            }),
        ).toBe("Set-Location -LiteralPath 'C:\\src\\contoso'; & \".\\setup-github.ps1\" -NoBrowser -Dashboard");
    });

    it("uses a forward slash on Linux paths", () => {
        expect(
            buildManualSetupCommand({
                provider: "github",
                workingDirectory: "/home/rob/contoso",
            }),
        ).toBe("Set-Location -LiteralPath '/home/rob/contoso'; & \"./setup-github.ps1\" -NoBrowser");
    });

    it("rejects an empty folder", () => {
        expect(() => buildManualSetupCommand({ provider: "github", workingDirectory: "  " })).toThrow(/folder/i);
    });
});

describe("buildDownloadCommand", () => {
    it("uses the provider release asset", () => {
        expect(buildDownloadCommand("github")).toContain("setup-github.ps1");
        expect(buildDownloadCommand("azdo")).toContain("setup-azdo.ps1");
    });
});
