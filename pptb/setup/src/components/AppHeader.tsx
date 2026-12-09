import type { Theme } from "../types";
import { MoonIcon, SunIcon } from "./Icons";
import { ProductBrand } from "./ProductBrand";

export interface AppHeaderProps {
    theme: Theme;
    onToggleTheme(): void;
}

export function AppHeader({ theme, onToggleTheme }: AppHeaderProps) {
    return (
        <header className="app-header">
            <ProductBrand />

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
