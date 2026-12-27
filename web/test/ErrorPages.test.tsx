import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AccountProvider } from "../src/components/AccountProvider.tsx";
import { CrashPage } from "../src/pages/CrashPage.tsx";
import { account, fakeApi, LOGGED_OUT, renderSite } from "./fakeApi.tsx";

describe("error pages", () => {
    it("show a page not found in the visitor's frame to someone logged out", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT });
        renderSite("/nowhere");
        expect(await screen.findByRole("alert")).toHaveTextContent("Page not found");
        expect(screen.getByRole("link", { name: "Sign up" })).toBeInTheDocument();
    });

    it("show a page not found in the player's frame to a player", async () => {
        fakeApi({ "GET /me": () => ({ data: account("Alice") }) });
        renderSite("/nowhere");
        expect(await screen.findByRole("alert")).toHaveTextContent("Page not found");
        expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
    });

    it("do not ask to log in when the server does not answer", async () => {
        fakeApi({ "GET /me": () => ({ status: 502, error: "Bad gateway" }) });
        const { router } = renderSite("/settings");
        expect(await screen.findByRole("alert")).toHaveTextContent("No answer");
        expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe("/settings");
    });

    it("catch a page that fails to draw", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT });
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        function Broken(): never {
            throw new Error("broken page");
        }
        const router = createMemoryRouter([{ path: "/", element: <Broken />, errorElement: <CrashPage /> }]);
        render(
            <AccountProvider>
                <RouterProvider router={router} />
            </AccountProvider>,
        );
        expect(await screen.findByRole("alert")).toHaveTextContent("Crash!");
        vi.restoreAllMocks();
    });
});
