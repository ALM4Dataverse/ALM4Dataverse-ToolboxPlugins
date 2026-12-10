using System;
using System.IO;
using System.Xml.Serialization;
using Alm4Dataverse.Toolbox;
using Xunit;

namespace Alm4Dataverse.Toolbox.Core.Tests;

public sealed class PluginSettingsXmlTests
{
    [Fact]
    public void Plugin_settings_round_trip_through_xml()
    {
        var serializer = new XmlSerializer(typeof(PluginSettings));
        var settings = new PluginSettings
        {
            WorkerConsentAcknowledgedVersion = "1.5.0",
            LocalSetupScriptPath = @"C:\temp\mock.ps1",
            SavedTargets =
            {
                new SavedTarget
                {
                    Id = "repository:github:owner/repo",
                    Kind = SavedTargetKinds.Repository,
                    Provider = Providers.GitHub,
                    Label = "owner/repo",
                    Repository = new RepositorySummary
                    {
                        Id = "owner/repo",
                        Name = "owner/repo",
                        Repository = "repo",
                    },
                    LastUsedAt = DateTimeOffset.UtcNow.ToString("o"),
                },
            },
            LastPlan = new LastPlan { Provider = Providers.GitHub, WorkingDirectory = @"C:\work" },
        };

        using var writer = new StringWriter();
        serializer.Serialize(writer, settings);
        using var reader = new StringReader(writer.ToString());
        var loaded = (PluginSettings)serializer.Deserialize(reader)!;
        Assert.Equal("1.5.0", loaded.WorkerConsentAcknowledgedVersion);
        Assert.Single(loaded.SavedTargets);
    }
}
