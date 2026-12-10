using System;
using System.Collections.Generic;
using Alm4Dataverse.Toolbox;
using Xunit;

namespace Alm4Dataverse.Toolbox.Core.Tests;

public sealed class SetupRequestBuilderTests
{
    [Fact]
    public void Builds_folder_target()
    {
        var request = SetupRequestBuilder.Build(new SetupDraft
        {
            Provider = Providers.GitHub,
            TargetKind = TargetKinds.Folder,
            WorkingDirectory = "  C:\\work  ",
            TenantId = "contoso.onmicrosoft.com",
            Ref = "stable",
            SharedRepository = "ALM4Dataverse/ALM4Dataverse",
            SharedRepositoryRef = "stable",
        });

        Assert.Equal(Providers.GitHub, request.Provider);
        Assert.Equal("C:\\work", request.WorkingDirectory);
        Assert.Equal("full", request.LauncherMode);
        Assert.Equal("contoso.onmicrosoft.com", request.TenantId);
        Assert.Equal("stable", request.Ref);
        Assert.Equal("ALM4Dataverse/ALM4Dataverse", request.SharedRepository);
        Assert.Equal("stable", request.SharedRepositoryRef);
        Assert.Null(request.RepositoryFullName);
    }

    [Fact]
    public void Builds_github_repository_target()
    {
        var request = SetupRequestBuilder.Build(new SetupDraft
        {
            Provider = Providers.GitHub,
            TargetKind = TargetKinds.Repository,
            Repository = new RepositorySummary
            {
                Id = "owner/repo",
                Name = "owner/repo",
                Repository = "repo",
            },
        });

        Assert.Equal("owner/repo", request.RepositoryFullName);
        Assert.Equal(string.Empty, request.WorkingDirectory);
    }

    [Fact]
    public void Builds_azure_devops_repository_target()
    {
        var request = SetupRequestBuilder.Build(new SetupDraft
        {
            Provider = Providers.AzureDevOps,
            TargetKind = TargetKinds.Repository,
            Repository = new RepositorySummary
            {
                Id = "org/project/repo",
                Name = "org / project / repo",
                Organization = "org",
                Project = "project",
                Repository = "repo",
            },
        });

        Assert.Equal("org", request.Organization);
        Assert.Equal("project", request.Project);
        Assert.Equal("repo", request.RepositoryName);
    }

    [Fact]
    public void New_repository_sets_new_repository_flag()
    {
        var request = SetupRequestBuilder.Build(new SetupDraft
        {
            Provider = Providers.GitHub,
            TargetKind = TargetKinds.NewRepository,
        });

        Assert.True(request.NewRepository);
    }

    [Fact]
    public void Dashboard_rejects_new_repository()
    {
        Assert.Throws<SetupWorkerException>(() => SetupRequestBuilder.Build(new SetupDraft
        {
            Provider = Providers.GitHub,
            TargetKind = TargetKinds.NewRepository,
        }, LaunchAction.Dashboard));
    }

    [Fact]
    public void Folder_target_requires_a_folder()
    {
        Assert.Throws<SetupWorkerException>(() => SetupRequestBuilder.Build(new SetupDraft
        {
            Provider = Providers.GitHub,
            TargetKind = TargetKinds.Folder,
        }));
    }

    [Fact]
    public void GitHub_rejects_azure_shared_source()
    {
        Assert.Throws<SetupWorkerException>(() => SetupRequestBuilder.Build(new SetupDraft
        {
            Provider = Providers.GitHub,
            TargetKind = TargetKinds.NewRepository,
            SharedSourceProvider = Providers.AzureDevOps,
        }));
    }

    [Fact]
    public void Shared_ref_requires_shared_repository()
    {
        Assert.Throws<SetupWorkerException>(() => SetupRequestBuilder.Build(new SetupDraft
        {
            Provider = Providers.GitHub,
            TargetKind = TargetKinds.NewRepository,
            SharedRepositoryRef = "stable",
        }));
    }
}

public sealed class SavedTargetsTests
{
    [Fact]
    public void Upsert_preserves_favorite_and_sorts_favorites_first()
    {
        var folder = SavedTargets.FolderTarget(Providers.GitHub, "C:\\work");
        var list = SavedTargets.UpsertSavedTarget(new List<SavedTarget>(), folder);
        list = SavedTargets.ToggleSavedTargetFavorite(list, folder.Id);
        list = SavedTargets.UpsertSavedTarget(list, new SavedTarget
        {
            Id = folder.Id,
            Kind = folder.Kind,
            Provider = folder.Provider,
            Label = "work",
            WorkingDirectory = folder.WorkingDirectory,
            LastUsedAt = DateTimeOffset.UtcNow.AddMinutes(1).ToString("o"),
        });

        Assert.Single(list);
        Assert.True(list[0].Favorite);
    }

    [Fact]
    public void Repository_targets_use_provider_identity()
    {
        var github = SavedTargets.RepositoryTarget(Providers.GitHub, new RepositorySummary
        {
            Id = "owner/repo",
            Name = "owner/repo",
            Repository = "repo",
        });
        var azdo = SavedTargets.RepositoryTarget(Providers.AzureDevOps, new RepositorySummary
        {
            Id = "org/project/repo",
            Name = "org / project / repo",
            Organization = "org",
            Project = "project",
            Repository = "repo",
        });

        Assert.Equal("repository:github:owner/repo", github.Id);
        Assert.Equal("repository:azdo:org/project/repo", azdo.Id);
    }

    [Fact]
    public void Repository_summary_from_wizard_parses_both_providers()
    {
        var github = SavedTargets.RepositorySummaryFromWizard(Providers.GitHub, "owner/repo");
        var azdo = SavedTargets.RepositorySummaryFromWizard(Providers.AzureDevOps, "org/project/repo");

        Assert.NotNull(github);
        Assert.Equal("owner/repo", github!.Name);
        Assert.NotNull(azdo);
        Assert.Equal("org", azdo!.Organization);
        Assert.Equal("project", azdo.Project);
        Assert.Equal("repo", azdo.Repository);
    }
}
