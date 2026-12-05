import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

async function bootstrap(): Promise<void> {
    if (import.meta.env.VITE_PPTB_MOCK === "1") {
        await import("./dev/mockHost");
    }

    const container = document.getElementById("root");
    if (!container) {
        throw new Error("The tool root element was not found.");
    }

    createRoot(container).render(
        <StrictMode>
            <App />
        </StrictMode>,
    );
}

void bootstrap();
