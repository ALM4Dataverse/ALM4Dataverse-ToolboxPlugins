import type { Provider } from "../types";
import { AzureDevOpsIcon, GitHubIcon } from "./Icons";

export interface ProviderChoiceProps {
    value: Provider;
    disabled?: boolean;
    compact?: boolean;
    onChange(provider: Provider): void;
}

const OPTIONS: Array<{
    value: Provider;
    title: string;
    description: string;
    icon: typeof GitHubIcon;
}> = [
    {
        value: "github",
        title: "GitHub Actions",
        description: "Repository, environments and workload identity federation in GitHub.",
        icon: GitHubIcon,
    },
    {
        value: "azdo",
        title: "Azure DevOps",
        description: "Pipelines, environments and variable groups in your organization.",
        icon: AzureDevOpsIcon,
    },
];

export function ProviderChoice({ value, disabled = false, compact = false, onChange }: ProviderChoiceProps) {
    return (
        <div className={compact ? "provider-tabs" : "provider-grid"} role="radiogroup" aria-label="Setup provider">
            {OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = value === option.value;
                return (
                    <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`provider-card${compact ? " compact" : ""}${selected ? " selected" : ""}`}
                        disabled={disabled}
                        onClick={() => onChange(option.value)}
                    >
                        <span className={`provider-icon ${option.value}`}>
                            <Icon size={compact ? 16 : 22} />
                        </span>
                        <span className="provider-copy">
                            <span className="provider-title">{option.title}</span>
                            {compact ? null : <span className="provider-description">{option.description}</span>}
                        </span>
                        {compact ? null : <span className="provider-check" aria-hidden />}
                    </button>
                );
            })}
        </div>
    );
}
