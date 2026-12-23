import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./pixi.ts";
import App from "./App.tsx";

const container = document.getElementById("app-container");
if (!container) throw new Error("#app-container is missing from index.html");

createRoot(container).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
