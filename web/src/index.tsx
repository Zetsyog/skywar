import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { AccountProvider } from "./components/AccountProvider.tsx";
import { showBrowserLanguage } from "./i18n.ts";
import { ROUTES } from "./routes.tsx";
import "./site.css";

showBrowserLanguage();

const root = document.getElementById("root");
if (!root) throw new Error("No #root element in index.html");

createRoot(root).render(
    <StrictMode>
        <AccountProvider>
            <RouterProvider router={createBrowserRouter(ROUTES)} />
        </AccountProvider>
    </StrictMode>,
);
