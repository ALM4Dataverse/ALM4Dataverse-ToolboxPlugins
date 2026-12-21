using System;

namespace Alm4Dataverse.Toolbox
{
    public enum LaunchAction
    {
        Setup,
        Dashboard,
    }

    public sealed class SetupDraft
    {
        public string Provider { get; set; } = Providers.GitHub;

        public string TargetKind { get; set; } = TargetKinds.Repository;

        public string WorkingDirectory { get; set; } = string.Empty;

        public RepositorySummary? Repository { get; set; }

        public string TenantId { get; set; } = string.Empty;

        public int? Port { get; set; }

        public string? SetupScriptPath { get; set; }
    }

    public static class SetupRequestBuilder
    {
        public static SetupStartRequest Build(SetupDraft draft, LaunchAction action = LaunchAction.Setup)
        {
            if (draft == null)
            {
                throw new ArgumentNullException(nameof(draft));
            }

            var provider = ToolboxValidation.NormalizeProvider(draft.Provider);
            var targetKind = NormalizeTargetKind(draft.TargetKind);
            if (action == LaunchAction.Dashboard &&
                (targetKind == TargetKinds.NewRepository ||
                 targetKind == TargetKinds.CreateSharedRepository ||
                 targetKind == TargetKinds.UpdateSharedRepository))
            {
                throw new SetupWorkerException("Choose an existing folder or repository to open the dashboard.");
            }

            var workingDirectory = targetKind == TargetKinds.Folder
                ? draft.WorkingDirectory.Trim()
                : string.Empty;
            if (targetKind == TargetKinds.Folder && workingDirectory.Length == 0)
            {
                throw new SetupWorkerException("Choose the folder where setup should run.");
            }

            var repository = draft.Repository;
            if (targetKind == TargetKinds.Repository && repository == null)
            {
                throw new SetupWorkerException("Choose or enter the repository setup should target.");
            }

            var request = new SetupStartRequest(provider, workingDirectory, LauncherMode: "full");
            if (targetKind == TargetKinds.NewRepository && action == LaunchAction.Setup)
            {
                request = request with { NewRepository = true };
            }
            if (targetKind == TargetKinds.CreateSharedRepository && action == LaunchAction.Setup)
            {
                request = request with { CreateSharedRepositoryOnly = true };
            }
            if (targetKind == TargetKinds.UpdateSharedRepository && action == LaunchAction.Setup)
            {
                request = request with { SharedRepositoryOnly = true };
            }
            if (action == LaunchAction.Dashboard)
            {
                request = request with { Dashboard = true };
            }

            var tenantId = ToolboxValidation.ValidateTenantId(draft.TenantId);
            if (tenantId.Length > 0)
            {
                request = request with { TenantId = tenantId };
            }

            var port = ToolboxValidation.ValidatePort(draft.Port);
            if (port.HasValue)
            {
                request = request with { Port = port.Value };
            }

            if (!string.IsNullOrWhiteSpace(draft.SetupScriptPath))
            {
                request = request with { SetupScriptPath = draft.SetupScriptPath!.Trim() };
            }

            if (targetKind == TargetKinds.Repository && repository != null)
            {
                if (provider == Providers.GitHub)
                {
                    request = request with
                    {
                        RepositoryFullName = ToolboxValidation.ValidateRepositoryFullName(repository.Name)
                            ?? throw new SetupWorkerException("The GitHub repository must use owner/repository format."),
                    };
                }
                else
                {
                    var organization = ToolboxValidation.ValidateRepositoryPart(repository.Organization, "organization");
                    var project = ToolboxValidation.ValidateRepositoryPart(repository.Project, "project");
                    var repositoryName = ToolboxValidation.ValidateRepositoryPart(repository.Repository, "repository");
                    if (organization == null || project == null || repositoryName == null)
                    {
                        throw new SetupWorkerException("Azure DevOps targets require an organization, project and repository.");
                    }
                    request = request with
                    {
                        Organization = organization,
                        Project = project,
                        RepositoryName = repositoryName,
                    };
                }
            }

            return request;
        }

        private static string NormalizeTargetKind(string? value)
        {
            var trimmed = (value ?? string.Empty).Trim();
            if (trimmed.Length == 0 || string.Equals(trimmed, TargetKinds.Repository, StringComparison.OrdinalIgnoreCase))
            {
                return TargetKinds.Repository;
            }
            if (string.Equals(trimmed, TargetKinds.Folder, StringComparison.OrdinalIgnoreCase))
            {
                return TargetKinds.Folder;
            }
            if (string.Equals(trimmed, TargetKinds.NewRepository, StringComparison.OrdinalIgnoreCase))
            {
                return TargetKinds.NewRepository;
            }
            if (string.Equals(trimmed, TargetKinds.CreateSharedRepository, StringComparison.OrdinalIgnoreCase))
            {
                return TargetKinds.CreateSharedRepository;
            }
            if (string.Equals(trimmed, TargetKinds.UpdateSharedRepository, StringComparison.OrdinalIgnoreCase))
            {
                return TargetKinds.UpdateSharedRepository;
            }
            throw new SetupWorkerException("The setup target kind must be folder, repository, newRepository, createSharedRepository or updateSharedRepository.");
        }
    }
}
