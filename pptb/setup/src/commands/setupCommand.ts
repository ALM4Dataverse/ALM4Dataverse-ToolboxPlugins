const GUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const TENANT_DOMAIN_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function validateTenantId(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) {
        return "";
    }
    if (trimmed.length > 253 || (!GUID_PATTERN.test(trimmed) && !TENANT_DOMAIN_PATTERN.test(trimmed))) {
        throw new Error("Tenant must be a GUID or a domain name such as contoso.onmicrosoft.com.");
    }
    return trimmed;
}

export function validatePort(value: number | null | undefined): number | undefined {
    if (value === null || value === undefined || value === 0) {
        return undefined;
    }
    if (!Number.isInteger(value) || value < 1024 || value > 65535) {
        throw new Error("Port must be between 1024 and 65535, or left empty for a free port.");
    }
    return value;
}
