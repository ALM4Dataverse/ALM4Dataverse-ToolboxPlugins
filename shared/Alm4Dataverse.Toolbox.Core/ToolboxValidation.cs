using System;
using System.Text.RegularExpressions;

namespace Alm4Dataverse.Toolbox
{
    public static class ToolboxValidation
    {
        private static readonly Regex GuidPattern = new Regex(
            "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
            RegexOptions.CultureInvariant);

        private static readonly Regex TenantDomainPattern = new Regex(
            "^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$",
            RegexOptions.CultureInvariant);

        private static readonly Regex RefPattern = new Regex(
            "^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$",
            RegexOptions.CultureInvariant);

        private static readonly Regex GitHubSharedRepositoryPattern = new Regex(
            "^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$",
            RegexOptions.CultureInvariant);

        private static readonly Regex RepositoryFullNamePattern = new Regex(
            "^[A-Za-z0-9][A-Za-z0-9._-]{0,99}/[A-Za-z0-9._-]{1,100}$",
            RegexOptions.CultureInvariant);

        public static string ValidateTenantId(string? value)
        {
            var trimmed = (value ?? string.Empty).Trim();
            if (trimmed.Length == 0)
            {
                return string.Empty;
            }
            if (trimmed.Length > 253 || (!GuidPattern.IsMatch(trimmed) && !TenantDomainPattern.IsMatch(trimmed)))
            {
                throw new SetupWorkerException("Tenant must be a GUID or a domain name such as contoso.onmicrosoft.com.");
            }
            return trimmed;
        }

        public static string ValidateRef(string? value)
        {
            var trimmed = (value ?? string.Empty).Trim();
            if (trimmed.Length == 0)
            {
                return string.Empty;
            }
            if (!RefPattern.IsMatch(trimmed) ||
                trimmed.IndexOf("..", StringComparison.Ordinal) >= 0 ||
                trimmed.IndexOf("@{", StringComparison.Ordinal) >= 0 ||
                trimmed.EndsWith("/", StringComparison.Ordinal) ||
                trimmed.EndsWith(".", StringComparison.Ordinal))
            {
                throw new SetupWorkerException("The ALM4Dataverse ref is not a valid branch, tag or commit.");
            }
            return trimmed;
        }

        public static string ValidateSharedRepository(string provider, string? value)
        {
            var trimmed = (value ?? string.Empty).Trim();
            if (trimmed.Length == 0)
            {
                return string.Empty;
            }
            if (trimmed.Length > 200 || ContainsControlCharacters(trimmed))
            {
                throw new SetupWorkerException("The shared repository name is not valid.");
            }
            if (string.Equals(provider, Providers.GitHub, StringComparison.Ordinal) &&
                !GitHubSharedRepositoryPattern.IsMatch(trimmed))
            {
                throw new SetupWorkerException("GitHub shared repositories must use owner/repository format.");
            }
            if (string.Equals(provider, Providers.AzureDevOps, StringComparison.Ordinal) &&
                (trimmed.IndexOf("/", StringComparison.Ordinal) >= 0 ||
                 trimmed.IndexOf("\\", StringComparison.Ordinal) >= 0 ||
                 trimmed.IndexOf("..", StringComparison.Ordinal) >= 0))
            {
                throw new SetupWorkerException("Azure DevOps shared repositories must use a repository name.");
            }
            return trimmed;
        }

        public static int? ValidatePort(int? value)
        {
            if (!value.HasValue || value.Value == 0)
            {
                return null;
            }
            if (value.Value < 1024 || value.Value > 65535)
            {
                throw new SetupWorkerException("Port must be between 1024 and 65535, or left empty for a free port.");
            }
            return value;
        }

        public static string? ValidateRepositoryFullName(string? value)
        {
            var trimmed = (value ?? string.Empty).Trim();
            if (trimmed.Length == 0)
            {
                return null;
            }
            if (!RepositoryFullNamePattern.IsMatch(trimmed))
            {
                throw new SetupWorkerException("The GitHub repository must use owner/repository format.");
            }
            return trimmed;
        }

        public static string? ValidateRepositoryPart(string? value, string label)
        {
            var trimmed = (value ?? string.Empty).Trim();
            if (trimmed.Length == 0)
            {
                return null;
            }
            if (trimmed.Length > 200 ||
                ContainsControlCharacters(trimmed) ||
                trimmed.IndexOf("/", StringComparison.Ordinal) >= 0 ||
                trimmed.IndexOf("\\", StringComparison.Ordinal) >= 0 ||
                trimmed.IndexOf("..", StringComparison.Ordinal) >= 0)
            {
                throw new SetupWorkerException($"The Azure DevOps {label} name is not valid.");
            }
            return trimmed;
        }

        public static string NormalizeProvider(string? provider)
        {
            var value = (provider ?? string.Empty).Trim().ToLowerInvariant();
            if (value == Providers.GitHub || value == Providers.AzureDevOps)
            {
                return value;
            }
            throw new SetupWorkerException("The setup provider must be github or azdo.");
        }

        public static bool ContainsControlCharacters(string value)
        {
            foreach (var character in value)
            {
                if (character < 0x20 || character == 0x7f)
                {
                    return true;
                }
            }
            return false;
        }
    }
}
