using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace Alm4Dataverse.Toolbox
{
    public static class SavedTargets
    {
        public const string StandardSharedRepository = "ALM4Dataverse/ALM4Dataverse";

        public static string ProviderLabel(string provider)
        {
            return string.Equals(provider, Providers.AzureDevOps, StringComparison.Ordinal)
                ? "Azure DevOps"
                : "GitHub Actions";
        }

        public static string RepositoryKey(string provider, RepositorySummary repository)
        {
            if (string.Equals(provider, Providers.GitHub, StringComparison.Ordinal))
            {
                return (repository.Name ?? string.Empty).ToLowerInvariant();
            }
            return $"{repository.Organization ?? string.Empty}/{repository.Project ?? string.Empty}/{repository.Repository}"
                .ToLowerInvariant();
        }

        public static string RepositoryLabel(RepositorySummary repository)
        {
            if (!string.IsNullOrWhiteSpace(repository.Organization))
            {
                return $"{repository.Project ?? string.Empty} / {repository.Repository}";
            }
            return repository.Name;
        }

        public static string RepositoryDetail(RepositorySummary repository)
        {
            if (!string.IsNullOrWhiteSpace(repository.Organization))
            {
                return repository.Organization!;
            }
            return !string.IsNullOrWhiteSpace(repository.DefaultBranch)
                ? $"Default branch {repository.DefaultBranch}"
                : "Remote repository";
        }

        public static SavedTarget FolderTarget(string provider, string workingDirectory, bool favorite = false)
        {
            var path = (workingDirectory ?? string.Empty).Trim();
            var name = FileNameOf(path);
            return new SavedTarget
            {
                Id = $"folder:{provider}:{path.ToLowerInvariant()}",
                Kind = SavedTargetKinds.Folder,
                Provider = provider,
                Label = name.Length > 0 ? name : path,
                WorkingDirectory = path,
                Favorite = favorite,
                LastUsedAt = DateTimeOffset.UtcNow.ToString("o"),
            };
        }

        public static SavedTarget RepositoryTarget(string provider, RepositorySummary repository, bool favorite = false)
        {
            return new SavedTarget
            {
                Id = $"repository:{provider}:{RepositoryKey(provider, repository)}",
                Kind = SavedTargetKinds.Repository,
                Provider = provider,
                Label = RepositoryLabel(repository),
                Repository = repository,
                Favorite = favorite,
                LastUsedAt = DateTimeOffset.UtcNow.ToString("o"),
            };
        }

        public static RepositorySummary? RepositorySummaryFromWizard(string provider, string value)
        {
            var parts = (value ?? string.Empty).Split('/')
                .Select(part => part.Trim())
                .ToArray();
            if (string.Equals(provider, Providers.GitHub, StringComparison.Ordinal) &&
                parts.Length == 2 &&
                parts.All(part => part.Length > 0))
            {
                return new RepositorySummary
                {
                    Id = string.Join("/", parts),
                    Name = string.Join("/", parts),
                    Organization = null,
                    Project = null,
                    Repository = parts[1],
                    DefaultBranch = null,
                };
            }
            if (string.Equals(provider, Providers.AzureDevOps, StringComparison.Ordinal) &&
                parts.Length == 3 &&
                parts.All(part => part.Length > 0))
            {
                return new RepositorySummary
                {
                    Id = string.Join("/", parts),
                    Name = string.Join(" / ", parts),
                    Organization = parts[0],
                    Project = parts[1],
                    Repository = parts[2],
                    DefaultBranch = null,
                };
            }
            return null;
        }

        public static string SavedTargetDescription(SavedTarget target)
        {
            if (string.Equals(target.Kind, SavedTargetKinds.Folder, StringComparison.Ordinal))
            {
                return target.WorkingDirectory ?? string.Empty;
            }
            return target.Repository == null ? string.Empty : RepositoryDetail(target.Repository);
        }

        public static List<SavedTarget> SortSavedTargets(IEnumerable<SavedTarget> targets)
        {
            return targets
                .OrderByDescending(target => target.Favorite)
                .ThenByDescending(target => target.LastUsedAt, StringComparer.Ordinal)
                .ToList();
        }

        public static List<SavedTarget> UpsertSavedTarget(IEnumerable<SavedTarget> targets, SavedTarget target)
        {
            var existing = targets.FirstOrDefault(item => string.Equals(item.Id, target.Id, StringComparison.Ordinal));
            var result = targets
                .Where(item => !string.Equals(item.Id, target.Id, StringComparison.Ordinal))
                .ToList();
            result.Add(new SavedTarget
            {
                Id = target.Id,
                Kind = target.Kind,
                Provider = target.Provider,
                Label = target.Label,
                WorkingDirectory = target.WorkingDirectory,
                Repository = target.Repository,
                Favorite = existing?.Favorite ?? target.Favorite,
                LastUsedAt = target.LastUsedAt,
            });
            return SortSavedTargets(result);
        }

        public static List<SavedTarget> ToggleSavedTargetFavorite(IEnumerable<SavedTarget> targets, string id)
        {
            return SortSavedTargets(targets.Select(target =>
            {
                if (!string.Equals(target.Id, id, StringComparison.Ordinal))
                {
                    return target;
                }
                return new SavedTarget
                {
                    Id = target.Id,
                    Kind = target.Kind,
                    Provider = target.Provider,
                    Label = target.Label,
                    WorkingDirectory = target.WorkingDirectory,
                    Repository = target.Repository,
                    Favorite = !target.Favorite,
                    LastUsedAt = target.LastUsedAt,
                };
            }));
        }

        public static List<SavedTarget> RemoveSavedTarget(IEnumerable<SavedTarget> targets, string id)
        {
            return targets
                .Where(target => !string.Equals(target.Id, id, StringComparison.Ordinal))
                .ToList();
        }

        public static bool IsSavedTarget(SavedTarget? target)
        {
            if (target == null)
            {
                return false;
            }
            if (target.Kind != SavedTargetKinds.Folder && target.Kind != SavedTargetKinds.Repository)
            {
                return false;
            }
            if (target.Provider != Providers.GitHub && target.Provider != Providers.AzureDevOps)
            {
                return false;
            }
            if (string.IsNullOrWhiteSpace(target.Id) ||
                string.IsNullOrWhiteSpace(target.Label) ||
                string.IsNullOrWhiteSpace(target.LastUsedAt))
            {
                return false;
            }
            if (target.Kind == SavedTargetKinds.Folder)
            {
                return !string.IsNullOrWhiteSpace(target.WorkingDirectory);
            }
            return target.Repository != null &&
                   !string.IsNullOrWhiteSpace(target.Repository.Id) &&
                   !string.IsNullOrWhiteSpace(target.Repository.Name) &&
                   !string.IsNullOrWhiteSpace(target.Repository.Repository);
        }

        public static List<SavedTarget> Sanitize(IEnumerable<SavedTarget>? targets)
        {
            return targets == null ? new List<SavedTarget>() : targets.Where(IsSavedTarget).ToList();
        }

        public static string FileNameOf(string value)
        {
            var segments = (value ?? string.Empty).Split('/', '\\');
            return segments.Length == 0 ? value ?? string.Empty : segments[segments.Length - 1];
        }
    }
}
