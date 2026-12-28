import { createRoot } from "react-dom/client";
import "./pixi.ts";
import { App } from "./App.tsx";
import { LogoLink } from "./components/LogoLink.tsx";
import { loadFonts } from "./fonts.ts";
import { startFrameFit } from "./frameFit.ts";
import { showBrowserLanguage } from "./i18n.ts";

showBrowserLanguage();
startFrameFit();

const container = document.getElementById("app-container");
if (!container) throw new Error("#app-container is missing from index.html");

// No <StrictMode>: in dev it runs every effect twice (mount, cleanup, mount).
// When Pixi has finished initialising before the second run, @pixi/react
// destroys the application in the cleanup and then rebuilds it on the same
// canvas, whose WebGL context is now lost. Firefox, which initialises fast,
// then freezes on the island screen.
// Pixi's canvas text is drawn once: start when its fonts are there
void loadFonts().then(() => {
    createRoot(container).render(
        <>
            <LogoLink />
            <App />
        </>,
    );
});
