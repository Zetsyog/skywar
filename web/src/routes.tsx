import type { RouteObject } from "react-router";
import { Layout } from "./components/Layout.tsx";
import { RequireAccount } from "./components/RequireAccount.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { IndexPage } from "./pages/IndexPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { WelcomePage } from "./pages/WelcomePage.tsx";

/** The site's pages. The game is not one of them: `/play/` is the client's, served beside the site. */
export const ROUTES: RouteObject[] = [
    { path: "/", element: <IndexPage />, children: [{ index: true, element: <HomePage /> }] },
    { path: "/login", element: <LoginPage /> },
    { path: "/welcome", element: <WelcomePage /> },
    {
        element: <Layout />,
        children: [
            { element: <RequireAccount />, children: [{ path: "/settings", element: <SettingsPage /> }] },
            { path: "*", element: <NotFoundPage /> },
        ],
    },
];
