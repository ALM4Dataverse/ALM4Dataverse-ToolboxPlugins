const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright-core");

function parseArgs(argv) {
    const args = {};
    for (let index = 0; index < argv.length; index++) {
        const value = argv[index];
        if (!value.startsWith("--")) {
            continue;
        }
        const key = value.slice(2);
        const next = argv[index + 1];
        args[key] = next && !next.startsWith("--") ? next : "true";
        if (next && !next.startsWith("--")) {
            index++;
        }
    }
    return args;
}

const args = parseArgs(process.argv.slice(2));
const debugPort = Number(args.debugPort || 9222);
const mode = args.mode || "live";
const phase = args.phase || "first";
const repo = args.repo || "rnwood/ALM4DataverseTest5";
const screenshotDir = path.resolve(args.screenshotDir || "artifacts/xrmtoolbox-e2e");
const timeout = Number(args.timeout || 240000);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
    const deadline = Date.now() + 90000;
    let lastError;
    while (Date.now() < deadline) {
        try {
            return await chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`);
        } catch (error) {
            lastError = error;
            await sleep(1000);
        }
    }
    throw new Error(`Could not connect to the WebView2 debug endpoint: ${lastError?.message}`);
}

async function findPage(browser) {
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
        for (const context of browser.contexts()) {
            const pages = context.pages().filter((page) => page.url().startsWith("http://127.0.0.1:"));
            if (pages.length > 0) {
                return pages[pages.length - 1];
            }
        }
        await sleep(1000);
    }
    throw new Error("The ALM4Dataverse XrmToolBox page did not appear.");
}

async function bodyText(page) {
    return page.locator("body").innerText();
}

async function waitForText(page, text, timeoutMs = timeout) {
    await page.waitForFunction(
        (needle) => document.body && document.body.innerText.includes(needle),
        text,
        { timeout: timeoutMs },
    );
}

async function clickButton(page, name) {
    const button = page.getByRole("button", { name, exact: true }).first();
    await button.waitFor({ state: "visible", timeout });
    await button.click();
}

async function waitForButtonEnabled(page, name, timeoutMs = timeout) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const button = page.getByRole("button", { name, exact: true }).first();
        if (await button.count() > 0 && await button.isEnabled()) {
            return button;
        }
        await sleep(500);
    }
    throw new Error(`Button '${name}' did not become enabled.`);
}

async function findWizardFrame(page, expectedText, timeoutMs = timeout) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        for (const frame of page.frames()) {
            if (frame === page.mainFrame()) {
                continue;
            }
            const url = frame.url();
            if (!url.startsWith("http://127.0.0.1:")) {
                continue;
            }
            try {
                const text = await frame.locator("body").innerText({ timeout: 3000 });
                if (text.includes(expectedText)) {
                    return { frame, text, url };
                }
            } catch {
                // The frame may still be loading.
            }
        }
        await sleep(1000);
    }
    throw new Error(`The setup wizard frame did not show '${expectedText}'.`);
}

async function main() {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const browser = await connect();
    const pages = browser.contexts().flatMap((context) => context.pages());
    console.error("PAGES", JSON.stringify(pages.map((page) => page.url())));
    const page = await findPage(browser);
    console.error("PAGE", page.url());
    const result = { mode, phase, repo, repositories: 0, setupFrame: null, wizardText: null, savedTarget: false };

    try {
        await page.bringToFront();
        await page.reload({ waitUntil: "domcontentloaded" });
        await sleep(1000);
        console.error("PAGE AFTER RELOAD", page.url());
        await waitForText(page, "ALM4Dataverse", 60000);

        if ((await bodyText(page)).includes("Welcome to ALM4Dataverse") ||
            (await bodyText(page)).includes("Your permission is needed to continue") ||
            (await bodyText(page)).includes("Why the setup worker needs permission")) {
            await clickButton(page, "Continue");
        }

        await waitForText(page, "Start a new setup", timeout);

        if (mode === "mock") {
            const azureDevOps = page.locator("button").filter({ hasText: "Azure DevOps" }).first();
            await azureDevOps.waitFor({ state: "visible", timeout });
            await azureDevOps.click();
            await waitForText(page, "mock-project / mock-repo", timeout);
        } else {
            await waitForText(page, repo, timeout);
        }

        const launcherText = await bodyText(page);
        const match = /(\d+)\s+repositor(?:y|ies)/.exec(launcherText);
        result.repositories = match ? Number(match[1]) : 0;
        await page.screenshot({ path: path.join(screenshotDir, `xrmtoolbox-launcher-${phase}.png`), fullPage: true });

        if (phase === "first") {
            const repoNeedle = mode === "mock" ? "mock-repo" : repo;
            const row = page.locator(".repository-row").filter({ hasText: repoNeedle }).first();
            await row.waitFor({ state: "visible", timeout });
            await row.click();

            const start = await waitForButtonEnabled(page, "Start setup");
            await start.click();

            const wizard = await findWizardFrame(
                page,
                mode === "mock" ? "ALM4Dataverse mock setup" : "Guided setup",
            );
            result.setupFrame = wizard.url;
            result.wizardText = wizard.text.slice(0, 2000);
            await page.screenshot({ path: path.join(screenshotDir, "xrmtoolbox-wizard.png"), fullPage: true });

            await clickButton(page, "Stop setup");
            await sleep(500);
            const stopButtons = page.getByRole("button", { name: "Stop setup", exact: true });
            await stopButtons.last().click();
            await waitForText(page, "Saved setups", timeout);
            await waitForText(page, mode === "mock" ? "mock-project / mock-repo" : repo, timeout);
            result.savedTarget = true;
            await page.screenshot({ path: path.join(screenshotDir, "xrmtoolbox-saved.png"), fullPage: true });
        } else {
            await waitForText(page, "Saved setups", timeout);
            await waitForText(page, mode === "mock" ? "mock-project / mock-repo" : repo, timeout);
            result.savedTarget = true;
            await page.screenshot({ path: path.join(screenshotDir, `xrmtoolbox-saved-reload-${phase}.png`), fullPage: true });
        }

        console.log(JSON.stringify(result));
    } catch (error) {
        try {
            await page.screenshot({ path: path.join(screenshotDir, `xrmtoolbox-failure-${phase}.png`), fullPage: true });
            console.error("BODY:\n" + (await bodyText(page)).slice(0, 4000));
        } catch {
            // Best effort.
        }
        throw error;
    } finally {
        await browser.close();
    }
}

main().catch((error) => {
    console.error(error.stack || error.message || String(error));
    process.exit(1);
});
