import { isWindowsPath } from "../api/paths";
import type { Provider } from "../types";

export interface SetupCommandOptions {
    provider: Provider;
    workingDirectory: string;
    tenantId?: string;
    ref?: string;
    port?: number;
    dashboard?: boolean;
}

const GUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const TENANT_DOMAIN_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export function quotePowerShellLiteral(value: string): string {
    if (CONTROL_CHARACTERS.test(value)) {
        throw new Error("The value contains characters that cannot be used in a PowerShell command.");
    }
    return `'${value.replace(/'/g, "''")}'`;
}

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

export function validateRef(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) {
        return "";
    }
    if (!REF_PATTERN.test(trimmed) || trimmed.includes("..") || trimmed.includes("@{") || trimmed.endsWith("/") || trimmed.endsWith(".")) {
        throw new Error("The ALM4Dataverse ref is not a valid branch, tag or commit.");
    }
    return trimmed;
}

export function validateSharedRepository(provider: Provider, value: string): string {
    const trimmed = value.trim();
    if (!trimmed) {
        return "";
    }
    if (trimmed.length > 200 || CONTROL_CHARACTERS.test(trimmed)) {
        throw new Error("The shared repository name is not valid.");
    }
    if (provider === "github" && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
        throw new Error("GitHub shared repositories must use owner/repository format.");
    }
    if (provider === "azdo" && (trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes(".."))) {
        throw new Error("Azure DevOps shared repositories must use a repository name.");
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

export function scriptNameFor(provider: Provider): string {
    return provider === "github" ? "setup-github.ps1" : "setup-azdo.ps1";
}

export function buildManualSetupCommand(options: SetupCommandOptions): string {
    if (!options.workingDirectory.trim()) {
        throw new Error("Select the folder where setup should run.");
    }
    if (options.workingDirectory.length > 1024) {
        throw new Error("The working folder path is too long.");
    }

    const parts = [`Set-Location -LiteralPath ${quotePowerShellLiteral(options.workingDirectory)}`];
    const prefix = isWindowsPath(options.workingDirectory) ? ".\\" : "./";
    const script = `& "${prefix}${scriptNameFor(options.provider)}" -NoBrowser`;

    const args: string[] = [];
    if (options.dashboard) {
        args.push("-Dashboard");
    }
    const port = validatePort(options.port);
    if (port !== undefined) {
        args.push(`-Port ${port}`);
    }
    const tenantId = validateTenantId(options.tenantId ?? "");
    if (tenantId) {
        args.push(`-TenantId ${quotePowerShellLiteral(tenantId)}`);
    }
    const ref = validateRef(options.ref ?? "");
    if (ref) {
        args.push(`-ALM4DataverseRef ${quotePowerShellLiteral(ref)}`);
    }

    parts.push(args.length > 0 ? `${script} ${args.join(" ")}` : script);
    return parts.join("; ");
}

export function buildDownloadCommand(provider: Provider): string {
    const script = scriptNameFor(provider);
    return `Invoke-WebRequest 'https://github.com/ALM4Dataverse/ALM4Dataverse/releases/latest/download/${script}' -OutFile '.\\${script}'`;
}
