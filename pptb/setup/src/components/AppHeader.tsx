import type { Theme } from "../types";
import { MoonIcon, SunIcon } from "./Icons";

export interface AppHeaderProps {
    theme: Theme;
    onToggleTheme(): void;
}

export function AppHeader({ theme, onToggleTheme }: AppHeaderProps) {
    return (
        <header className="app-header">
            <div className="brand">
                <img className="brand-logo" src="./logo.png" alt="ALM4Dataverse" />
                <span className="brand-text">
                    <span>Setup &amp; Dashboard</span>
                </span>
            </div>

            <div className="header-actions">
                <button
                    type="button"
                    className="icon-button"
                    onClick={onToggleTheme}
                    aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                    title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                >
                    {theme === "dark" ? <SunIcon /> : <MoonIcon />}
                </button>
            </div>
        </header>
    );
}
