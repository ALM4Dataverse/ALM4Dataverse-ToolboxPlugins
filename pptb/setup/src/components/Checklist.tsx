import type { Provider } from "../types";
import { ExternalIcon } from "./Icons";

export interface ChecklistProps {
    provider: Provider;
    repositoryUrl: string | null;
    onOpen(url: string): void;
}

interface ChecklistItem {
    title: string;
    description: string;
    url: string;
    action: string;
}

const DOCS = "https://github.com/ALM4Dataverse/ALM4Dataverse/blob/main/docs";

function itemsFor(provider: Provider, repositoryUrl: string | null): ChecklistItem[] {
    const variables: ChecklistItem =
        provider === "github"
            ? {
                  title: "Add GitHub variables and secrets",
                  description: "Fill the environment checklist for each target. Secrets stay in GitHub, never in alm-config.psd1.",
                  url: `${DOCS}/setup/github-variables.md`,
                  action: "Open checklist",
              }
            : {
                  title: "Fill the Azure DevOps variable groups",
                  description: "Supply connection values and secrets for each environment in its variable group.",
                  url: `${DOCS}/config/azdo-environment-variable-group.md`,
                  action: "Open guide",
              };

    const deployment: ChecklistItem = {
        title: "Add deployment approvers",
        description: "Require a reviewer for every production deployment. Setup adds only you initially.",
        url: `${DOCS}/usage/deploying.md`,
        action: "Open guide",
    };

    const exportItem: ChecklistItem = {
        title: "Run EXPORT",
        description: "Capture the unmanaged solutions from development as the source of truth.",
        url: `${DOCS}/usage/exporting-changes.md`,
        action: "Open guide",
    };

    const buildItem: ChecklistItem = {
        title: "Check the first BUILD",
        description: "BUILD packages the exported commit and publishes a numbered prerelease.",
        url: `${DOCS}/usage/building-releases.md`,
        action: "Open guide",
    };

    const deployItem: ChecklistItem = {
        title: "Deploy to TEST",
        description: "Promote the build to your first non-production environment and smoke-test the app.",
        url: `${DOCS}/usage/deploying.md`,
        action: "Open guide",
    };

    const items = [variables, deployment, exportItem, buildItem, deployItem];
    if (repositoryUrl) {
        items.unshift({
            title: "Open the application repository",
            description:
                provider === "github"
                    ? "Review the merged workflows and run the first EXPORT from the Actions tab."
                    : "Review the generated pipelines and run the first EXPORT from Pipelines.",
            url: provider === "github" ? `${repositoryUrl.replace(/\/$/, "")}/actions` : repositoryUrl,
            action: provider === "github" ? "Open Actions" : "Open repository",
        });
    }
    return items;
}

export function Checklist({ provider, repositoryUrl, onOpen }: ChecklistProps) {
    return (
        <ol className="checklist">
            {itemsFor(provider, repositoryUrl).map((item, index) => (
                <li key={item.title}>
                    <span className="checklist-index">{index + 1}</span>
                    <div className="checklist-copy">
                        <strong>{item.title}</strong>
                        <p>{item.description}</p>
                    </div>
                    <button type="button" className="button subtle" onClick={() => onOpen(item.url)}>
                        {item.action}
                        <ExternalIcon size={13} />
                    </button>
                </li>
            ))}
        </ol>
    );
}
