import type { RouteObject } from "react-router";
import { PlayerLayout } from "./components/PlayerLayout.tsx";
import { RequireAccount } from "./components/RequireAccount.tsx";
import { SiteLayout } from "./components/SiteLayout.tsx";
import { VisitorLayout } from "./components/VisitorLayout.tsx";
import { BonusPage } from "./pages/BonusPage.tsx";
import { CrashPage } from "./pages/CrashPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { IndexPage } from "./pages/IndexPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { PresentPage } from "./pages/PresentPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { SignupPage } from "./pages/SignupPage.tsx";
import { WelcomePage } from "./pages/WelcomePage.tsx";

/** The site's pages. The game is not one of them: `/play/` is the client's, served beside the site. */
export const ROUTES: RouteObject[] = [
    {
        // A page that fails to draw shows the crash panel, not a blank page
        errorElement: <CrashPage />,
        children: [
            { path: "/", element: <IndexPage />, children: [{ index: true, element: <HomePage /> }] },
            {
                // The public pages, in the visitor's frame
                element: <VisitorLayout />,
                children: [
                    { path: "/present", element: <PresentPage /> },
                    { path: "/login", element: <LoginPage /> },
                    { path: "/signup", element: <SignupPage /> },
                    { path: "/welcome", element: <WelcomePage /> },
                    { path: "/bonus", element: <BonusPage /> },
                ],
            },
            {
                element: <RequireAccount />,
                children: [{ element: <PlayerLayout />, children: [{ path: "/settings", element: <SettingsPage /> }] }],
            },
            { element: <SiteLayout />, children: [{ path: "*", element: <NotFoundPage /> }] },
        ],
    },
];
