using System;
using System.Collections.Generic;
using System.Linq;
using Alm4Dataverse.Toolbox;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using XrmToolBox.Extensibility;

namespace Alm4Dataverse.XrmToolBox
{
    /// <summary>
    /// Persists the React tool's generic settings contract through XrmToolBox's
    /// SettingsManager so saved targets and the last plan survive tool restarts.
    /// </summary>
    internal sealed class PluginSettingsStore
    {
        private readonly object _gate = new object();
        private PluginSettings _settings;

        public PluginSettingsStore()
        {
            if (!SettingsManager.Instance.TryLoad(typeof(Plugin), out PluginSettings loaded) || loaded == null)
            {
                loaded = new PluginSettings();
            }

            loaded.SavedTargets = SavedTargets.Sanitize(loaded.SavedTargets);
            loaded.LocalSetupScripts ??= new List<SettingValue>();
            loaded.AdditionalSettings ??= new List<SettingValue>();
            _settings = loaded;
        }

        public string? WorkerNuGetSource
        {
            get
            {
                lock (_gate)
                {
                    return _settings.WorkerNuGetSource;
                }
            }
            set
            {
                lock (_gate)
                {
                    _settings.WorkerNuGetSource = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
                }
                Save();
            }
        }

        public JToken? Get(string key)
        {
            lock (_gate)
            {
                switch (key)
                {
                    case "theme":
                        return ToToken(_settings.Theme);
                    case "workerConsentAcknowledgedVersion":
                        return ToToken(_settings.WorkerConsentAcknowledgedVersion);
                    case "lastPlan":
                        return _settings.LastPlan == null ? JValue.CreateNull() : JToken.FromObject(_settings.LastPlan);
                    case "savedTargets":
                        return JToken.FromObject(_settings.SavedTargets ?? new List<SavedTarget>());
                    case "localSetupScriptPath":
                        return ToToken(_settings.LocalSetupScriptPath);
                    case "localSetupScripts":
                        return JObject.FromObject(ToDictionary(_settings.LocalSetupScripts));
                    case "workerNuGetSource":
                        return ToToken(_settings.WorkerNuGetSource);
                    default:
                        var stored = _settings.AdditionalSettings
                            .FirstOrDefault(item => string.Equals(item.Key, key, StringComparison.Ordinal));
                        return stored == null || string.IsNullOrWhiteSpace(stored.Value)
                            ? null
                            : JToken.Parse(stored.Value);
                }
            }
        }

        public void Set(string key, JToken? value)
        {
            lock (_gate)
            {
                switch (key)
                {
                    case "theme":
                        _settings.Theme = ReadString(value);
                        break;
                    case "workerConsentAcknowledgedVersion":
                        _settings.WorkerConsentAcknowledgedVersion = ReadString(value);
                        break;
                    case "lastPlan":
                        _settings.LastPlan = value == null || value.Type == JTokenType.Null
                            ? null
                            : value.ToObject<LastPlan>();
                        break;
                    case "savedTargets":
                        _settings.SavedTargets = value == null || value.Type == JTokenType.Null
                            ? new List<SavedTarget>()
                            : SavedTargets.Sanitize(value.ToObject<List<SavedTarget>>());
                        break;
                    case "localSetupScriptPath":
                        _settings.LocalSetupScriptPath = ReadString(value);
                        break;
                    case "localSetupScripts":
                        _settings.LocalSetupScripts = ToSettingValues(
                            value == null || value.Type == JTokenType.Null
                                ? null
                                : value.ToObject<Dictionary<string, string>>());
                        break;
                    case "workerNuGetSource":
                        _settings.WorkerNuGetSource = ReadString(value);
                        break;
                    default:
                        var json = value == null || value.Type == JTokenType.Null
                            ? string.Empty
                            : value.ToString(Formatting.None);
                        var existing = _settings.AdditionalSettings
                            .FirstOrDefault(item => string.Equals(item.Key, key, StringComparison.Ordinal));
                        if (existing == null)
                        {
                            existing = new SettingValue { Key = key };
                            _settings.AdditionalSettings.Add(existing);
                        }
                        existing.Value = json;
                        break;
                }
            }
            Save();
        }

        public void Save()
        {
            lock (_gate)
            {
                SettingsManager.Instance.Save(typeof(Plugin), _settings);
            }
        }

        private static JToken? ToToken(string? value)
        {
            return string.IsNullOrWhiteSpace(value) ? null : new JValue(value);
        }

        private static string? ReadString(JToken? value)
        {
            if (value == null || value.Type == JTokenType.Null)
            {
                return null;
            }
            return value.Type == JTokenType.String ? value.Value<string>() : value.ToString(Formatting.None);
        }

        private static Dictionary<string, string> ToDictionary(IEnumerable<SettingValue>? values)
        {
            return (values ?? Enumerable.Empty<SettingValue>())
                .Where(item => !string.IsNullOrWhiteSpace(item.Key))
                .GroupBy(item => item.Key, StringComparer.Ordinal)
                .ToDictionary(group => group.Key, group => group.Last().Value ?? string.Empty, StringComparer.Ordinal);
        }

        private static List<SettingValue> ToSettingValues(Dictionary<string, string>? values)
        {
            return (values ?? new Dictionary<string, string>())
                .Select(pair => new SettingValue { Key = pair.Key, Value = pair.Value ?? string.Empty })
                .ToList();
        }
    }
}
