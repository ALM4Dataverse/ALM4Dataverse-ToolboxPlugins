import { fileNameOf } from "../api/paths";
import type { Provider, RepositorySummary, SavedTarget } from "../types";

export function providerLabel(provider: Provider): string {
    return provider === "github" ? "GitHub Actions" : "Azure DevOps";
}

export function repositoryKey(provider: Provider, repository: RepositorySummary): string {
    if (provider === "github") {
        return repository.name.toLowerCase();
    }
    return `${repository.organization ?? ""}/${repository.project ?? ""}/${repository.repository}`.toLowerCase();
}

export function repositoryLabel(repository: RepositorySummary): string {
    if (repository.organization) {
        return `${repository.project ?? ""} / ${repository.repository}`;
    }
    return repository.name;
}

export function repositoryDetail(repository: RepositorySummary): string {
    if (repository.organization) {
        return repository.organization;
    }
    return repository.defaultBranch ? `Default branch ${repository.defaultBranch}` : "Remote repository";
}

export function folderTarget(provider: Provider, workingDirectory: string, favorite = false): SavedTarget {
    const path = workingDirectory.trim();
    const name = fileNameOf(path) || path;
    return {
        id: `folder:${provider}:${path.toLowerCase()}`,
        kind: "folder",
        provider,
        label: name,
        workingDirectory: path,
        favorite,
        lastUsedAt: new Date().toISOString(),
    };
}

export function repositoryTarget(provider: Provider, repository: RepositorySummary, favorite = false): SavedTarget {
    return {
        id: `repository:${provider}:${repositoryKey(provider, repository)}`,
        kind: "repository",
        provider,
        label: repositoryLabel(repository),
        repository,
        favorite,
        lastUsedAt: new Date().toISOString(),
    };
}

export function repositorySummaryFromWizard(provider: Provider, value: string): RepositorySummary | null {
    const parts = value.split("/").map((part) => part.trim());
    if (provider === "github" && parts.length === 2 && parts.every(Boolean)) {
        return {
            id: parts.join("/"),
            name: parts.join("/"),
            organization: null,
            project: null,
            repository: parts[1]!,
            defaultBranch: null,
        };
    }
    if (provider === "azdo" && parts.length === 3 && parts.every(Boolean)) {
        return {
            id: parts.join("/"),
            name: parts.join(" / "),
            organization: parts[0]!,
            project: parts[1]!,
            repository: parts[2]!,
            defaultBranch: null,
        };
    }
    return null;
}

export function savedTargetDescription(target: SavedTarget): string {
    if (target.kind === "folder") {
        return target.workingDirectory ?? "";
    }
    return target.repository ? repositoryDetail(target.repository) : "";
}

export function sortSavedTargets(targets: SavedTarget[]): SavedTarget[] {
    return [...targets].sort((left, right) => {
        if (left.favorite !== right.favorite) {
            return left.favorite ? -1 : 1;
        }
        return right.lastUsedAt.localeCompare(left.lastUsedAt);
    });
}

export function upsertSavedTarget(targets: SavedTarget[], target: SavedTarget): SavedTarget[] {
    const existing = targets.find((item) => item.id === target.id);
    return sortSavedTargets([
        ...targets.filter((item) => item.id !== target.id),
        { ...target, favorite: existing?.favorite ?? target.favorite },
    ]);
}

export function toggleSavedTargetFavorite(targets: SavedTarget[], id: string): SavedTarget[] {
    return sortSavedTargets(targets.map((target) => (target.id === id ? { ...target, favorite: !target.favorite } : target)));
}

export function removeSavedTarget(targets: SavedTarget[], id: string): SavedTarget[] {
    return targets.filter((target) => target.id !== id);
}

export function isSavedTarget(value: unknown): value is SavedTarget {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const record = value as Record<string, unknown>;
    if (record["kind"] !== "folder" && record["kind"] !== "repository") {
        return false;
    }
    if (record["provider"] !== "github" && record["provider"] !== "azdo") {
        return false;
    }
    if (
        typeof record["id"] !== "string" ||
        typeof record["label"] !== "string" ||
        typeof record["favorite"] !== "boolean" ||
        typeof record["lastUsedAt"] !== "string"
    ) {
        return false;
    }
    if (record["kind"] === "folder") {
        return typeof record["workingDirectory"] === "string" && record["workingDirectory"].length > 0;
    }
    return isRepositorySummary(record["repository"]);
}

export function isSavedTargetArray(value: unknown): value is SavedTarget[] {
    return Array.isArray(value) && value.every(isSavedTarget);
}

export function isRepositorySummary(value: unknown): value is RepositorySummary {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const record = value as Record<string, unknown>;
    return (
        typeof record["id"] === "string" &&
        typeof record["name"] === "string" &&
        typeof record["repository"] === "string" &&
        (typeof record["organization"] === "string" || record["organization"] === null) &&
        (typeof record["project"] === "string" || record["project"] === null) &&
        (typeof record["defaultBranch"] === "string" || record["defaultBranch"] === null)
    );
}
