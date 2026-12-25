import { documentationUrl } from "../api/pinnedRelease";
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

function itemsFor(provider: Provider, repositoryUrl: string | null): ChecklistItem[] {
    const variables: ChecklistItem =
        provider === "github"
            ? {
                  title: "Add GitHub variables and secrets",
                  description: "Check that each environment has its connection IDs, values and secrets. Secrets stay in GitHub, never in alm-config.psd1.",
                  url: documentationUrl("setup/github-variables/"),
                  action: "Open checklist",
              }
            : {
                  title: "Fill the Azure DevOps variable groups",
                  description: "Check that each environment's variable group has its connection IDs, values and secrets.",
                  url: documentationUrl("config/azdo-environment-variable-group/"),
                  action: "Open guide",
              };

    const connections: ChecklistItem = {
        title: "Get connections ready in each environment",
        description:
            "Share each connection with that environment's app registration, so DEPLOY can turn your flows on. Skip this if your app has no connections.",
        url: documentationUrl("concepts/settings-and-connections/#prepare-the-target-connection"),
        action: "Open guide",
    };

    const exportItem: ChecklistItem = {
        title: "Run EXPORT",
        description: "Publish your changes in development first. EXPORT then saves your solutions in Git.",
        url: documentationUrl("usage/exporting-changes/"),
        action: "Open guide",
    };

    const buildItem: ChecklistItem = {
        title: "Check the first BUILD",
        description: "BUILD starts after EXPORT and makes the numbered package that you deploy.",
        url: documentationUrl("usage/building-releases/"),
        action: "Open guide",
    };

    const deployItem: ChecklistItem = {
        title: "Deploy to test",
        description: "Deploy that build, then sign in to test as an ordinary user and complete one real task.",
        url: documentationUrl("usage/deploying/"),
        action: "Open guide",
    };

    const approvals: ChecklistItem = {
        title: "Add approvers for production",
        description: "Choose who must approve each production deployment. Do this before your first one.",
        url: documentationUrl("concepts/approvals-and-releases/"),
        action: "Open guide",
    };

    const team: ChecklistItem = {
        title: "Agree how your team will work",
        description: "Decide who exports, reviews and approves before you use this for production.",
        url: documentationUrl("concepts/how-your-team-works/"),
        action: "Open guide",
    };

    const items = [variables, connections, exportItem, buildItem, deployItem, approvals, team];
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
