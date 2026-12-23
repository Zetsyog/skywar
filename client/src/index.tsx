import { createRoot } from "react-dom/client";
import "./pixi.ts";
import { App } from "./App.tsx";

const container = document.getElementById("app-container");
if (!container) throw new Error("#app-container is missing from index.html");

// No <StrictMode>: in dev it runs every effect twice (mount, cleanup, mount).
// When Pixi has finished initialising before the second run, @pixi/react
// destroys the application in the cleanup and then rebuilds it on the same
// canvas, whose WebGL context is now lost. Firefox, which initialises fast,
// then freezes on the island screen.
createRoot(container).render(<App />);
