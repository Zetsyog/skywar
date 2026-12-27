import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BUILDINGS, Race, SHIPS } from "@skywar/common";
import { account, fakeApi, LOGGED_OUT, loginOptions, renderSite } from "./fakeApi.tsx";

const GITHUB = [{ id: "github", label: "GitHub" }];

describe("LandingPage", () => {
    it("logs in from the small form with the dev login", async () => {
        const sent = fakeApi({
            "GET /me": () => LOGGED_OUT,
            "GET /auth/providers": () => ({ data: loginOptions([], true) }),
            "POST /auth/dev": () => ({ data: account("Bob") }),
        });
        renderSite("/");

        await userEvent.type(await screen.findByRole("textbox", { name: "Name" }), "Bob");
        await userEvent.click(screen.getByRole("button", { name: "Log in" }));

        expect(await screen.findByText("Welcome back, Bob!")).toBeInTheDocument();
        expect(sent).toContainEqual({ route: "POST /auth/dev", body: { name: "Bob" } });
    });

    it("offers the providers by their name, the presentation and the signup", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT, "GET /auth/providers": () => ({ data: loginOptions(GITHUB) }) });
        renderSite("/");

        expect(await screen.findByRole("link", { name: "GitHub" })).toHaveAttribute(
            "href",
            "/api/auth/login/github?return=%2F",
        );
        expect(screen.getByRole("link", { name: "Discover the game" })).toHaveAttribute("href", "/present");
        expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup");
        expect(screen.queryByRole("link", { name: "Log in to play" })).not.toBeInTheDocument();
    });
});

describe("SignupPage", () => {
    it("offers the providers to a newcomer, and the login to a player", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT, "GET /auth/providers": () => ({ data: loginOptions(GITHUB) }) });
        renderSite("/signup");

        expect(await screen.findByRole("heading", { name: "Sign up" })).toBeInTheDocument();
        expect(await screen.findByRole("link", { name: "Sign up with GitHub" })).toHaveAttribute(
            "href",
            "/api/auth/login/github?return=%2F",
        );
        expect(screen.getByRole("link", { name: "Log in!" })).toHaveAttribute("href", "/login");
    });

    it("sends a player logged in to the home page", async () => {
        fakeApi({ "GET /me": () => ({ data: account("Alice") }) });
        const { router } = renderSite("/signup");
        expect(await screen.findByText("Welcome back, Alice!")).toBeInTheDocument();
        expect(router.state.location.pathname).toBe("/");
    });
});

describe("VisitorLayout", () => {
    it("has the menu of a visitor and one of the four banners", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT, "GET /auth/providers": () => ({ data: loginOptions([]) }) });
        renderSite("/login");

        const menu = await screen.findByRole("navigation", { name: "Main menu" });
        const links = within(menu).getAllByRole("link");
        expect(links.map((link) => link.getAttribute("href"))).toEqual(["/present", "/signup", "/login", "/bonus"]);
        expect(sessionStorage.getItem("skywar.banner")).toMatch(/^[1-4]$/);
    });
});

describe("PresentPage", () => {
    it("tells the counts of the playable race", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT });
        renderSite("/present");

        const ships = SHIPS.filter((s) => s.race === Race.RACE0).length;
        const buildings = BUILDINGS.filter((b) => b.race === Race.RACE0).length;
        expect(await screen.findByText(`${ships.toString()} combat units`)).toBeInTheDocument();
        expect(screen.getByText(`${buildings.toString()} buildings`)).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Sign up, it is free" })).toHaveAttribute("href", "/signup");
    });

    it("opens a screenshot over the page, and closes it", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT });
        renderSite("/present");

        await userEvent.click(await screen.findByRole("button", { name: "Screenshot 3" }));
        const shown = screen.getByRole("dialog", { name: "Screenshot 3" });
        expect(within(shown).getByRole("img")).toHaveAttribute("src", "/assets/screens/screenshot03.jpg");

        await userEvent.click(within(shown).getByRole("button", { name: "Close" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
});

describe("BonusPage", () => {
    it("offers the wallpaper in each size", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT });
        renderSite("/bonus");

        expect(await screen.findByRole("link", { name: "1680 × 1050" })).toHaveAttribute(
            "href",
            "/assets/backgrounds/skywar_1680x1050.jpg",
        );
        expect(screen.getAllByRole("link", { name: /^\d+ × \d+$/ })).toHaveLength(5);
    });
});

describe("PlayerLayout", () => {
    it("shows the credit counter and logs out from its round button", async () => {
        const sent = fakeApi({
            "GET /me": () => ({ data: account("Alice") }),
            "POST /auth/logout": () => ({}),
            "GET /auth/providers": () => ({ data: loginOptions([]) }),
        });
        renderSite("/");

        expect(await screen.findByTitle("0 credits")).toHaveTextContent("000");
        await userEvent.click(screen.getByRole("button", { name: "Log out" }));

        expect(await screen.findByRole("link", { name: "Log in to play" })).toBeInTheDocument();
        expect(sent).toContainEqual({ route: "POST /auth/logout", body: {} });
    });
});
