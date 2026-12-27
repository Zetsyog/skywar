import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { account, fakeApi, LOGGED_OUT, loginOptions, renderSite } from "./fakeApi.tsx";

describe("LoginPage", () => {
    it("offers only the providers the server has", async () => {
        fakeApi({
            "GET /me": () => LOGGED_OUT,
            "GET /auth/providers": () => ({ data: loginOptions([{ id: "github", label: "GitHub" }]) }),
        });
        renderSite("/login?return=/settings");

        const github = await screen.findByRole("link", { name: "Log in with GitHub" });
        expect(github).toHaveAttribute("href", "/api/auth/login/github?return=%2Fsettings");
        expect(screen.queryByRole("link", { name: /Discord/ })).not.toBeInTheDocument();
        expect(screen.queryByText("Dev login")).not.toBeInTheDocument();
    });

    it("says when there is no way to log in", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT, "GET /auth/providers": () => ({ data: loginOptions([]) }) });
        renderSite("/login");
        expect(await screen.findByText("No way to log in is configured on this server.")).toBeInTheDocument();
    });

    it("explains why a login came back", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT, "GET /auth/providers": () => ({ data: loginOptions([]) }) });
        renderSite("/login?error=state");
        expect(await screen.findByRole("alert")).toHaveTextContent("The login expired");
    });

    it("logs in with the dev login and goes back", async () => {
        const sent = fakeApi({
            "GET /me": () => LOGGED_OUT,
            "GET /auth/providers": () => ({ data: loginOptions([], true) }),
            "POST /auth/dev": () => ({ data: account("Bob") }),
            "GET /me/identities": () => ({ data: [] }),
            "GET /me/sessions": () => ({ data: [] }),
        });
        const { router } = renderSite("/login?return=/settings");

        await userEvent.type(await screen.findByLabelText("Name"), "Bob");
        await userEvent.click(screen.getByRole("button", { name: "Log in" }));

        expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe("/settings");
        expect(sent).toContainEqual({ route: "POST /auth/dev", body: { name: "Bob" } });
    });

    it("tells a dev login its name is taken", async () => {
        fakeApi({
            "GET /me": () => LOGGED_OUT,
            "GET /auth/providers": () => ({ data: loginOptions([], true) }),
            "POST /auth/dev": () => ({ status: 409, error: "Display name taken" }),
        });
        renderSite("/login");

        await userEvent.type(await screen.findByLabelText("Name"), "Bob");
        await userEvent.click(screen.getByRole("button", { name: "Log in" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Another player already has that name.");
    });
});
