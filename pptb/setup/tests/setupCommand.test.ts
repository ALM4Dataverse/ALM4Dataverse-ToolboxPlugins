import { describe, expect, it } from "vitest";
import { validatePort, validateTenantId } from "../src/commands/setupCommand";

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
