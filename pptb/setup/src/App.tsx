import { AppHeader } from "./components/AppHeader";
import { useSetupController } from "./state/useSetupController";
import { DoneView } from "./views/DoneView";
import { ErrorView } from "./views/ErrorView";
import { PrepareView } from "./views/PrepareView";
import { SetupView } from "./views/SetupView";
import { StartingView } from "./views/StartingView";
import { UnsupportedHostView } from "./views/UnsupportedHostView";

export default function App() {
    const controller = useSetupController();
    const { state, host } = controller;

    if (!host.isAvailable || !host.isDesktop) {
        return <UnsupportedHostView host={host} />;
    }

    return (
        <div className="app-shell">
            {state.phase === "setup" ? null : (
                <AppHeader
                    theme={state.theme}
                    onToggleTheme={() => controller.setTheme(state.theme === "dark" ? "light" : "dark")}
                />
            )}

            <main className={`app-main phase-${state.phase}`}>
                {state.phase === "prepare" ? <PrepareView controller={controller} /> : null}
                {state.phase === "starting" ? <StartingView controller={controller} /> : null}
                {state.phase === "setup" ? <SetupView controller={controller} /> : null}
                {state.phase === "done" ? <DoneView controller={controller} /> : null}
                {state.phase === "error" ? <ErrorView controller={controller} /> : null}
            </main>
        </div>
    );
}
