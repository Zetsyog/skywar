import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { account, fakeApi, LOGGED_OUT, loginOptions, renderSite } from "./fakeApi.tsx";

describe("RequireAccount", () => {
    it("sends someone logged out to the login, to come back afterwards", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT, "GET /auth/providers": () => ({ data: loginOptions([]) }) });
        const { router } = renderSite("/settings?linked=github");

        expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe("/login");
        expect(router.state.location.search).toBe(`?return=${encodeURIComponent("/settings?linked=github")}`);
    });

    it("lets a player logged in through", async () => {
        fakeApi({
            "GET /me": () => ({ data: account() }),
            "GET /me/identities": () => ({ data: [] }),
            "GET /me/sessions": () => ({ data: [] }),
        });
        renderSite("/settings");
        expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    });
});

describe("IndexPage", () => {
    it("shows the landing to someone logged out", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT });
        renderSite("/");
        expect(await screen.findByRole("link", { name: "Log in to play" })).toHaveAttribute("href", "/login");
    });

    it("shows the home page to a player logged in", async () => {
        fakeApi({
            "GET /me": () => ({ data: account("Alice") }),
            "GET /games": () => ({ data: [], meta: { speeds: ["normal"], settleMinutes: 0 } }),
        });
        renderSite("/");
        expect(await screen.findByText("Welcome back, Alice!")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Create the game" })).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: "Play" })).not.toBeInTheDocument();
    });

    it("says when the server cannot be reached", async () => {
        fakeApi({ "GET /me": () => ({ status: 502, error: "Bad gateway" }) });
        renderSite("/");
        expect(await screen.findByText(/Cannot reach the server/)).toBeInTheDocument();
    });
});
