import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { SignupInfo } from "@skywar/common";
import { account, fakeApi, LOGGED_OUT, renderSite } from "./fakeApi.tsx";

const SIGNUP: SignupInfo = {
    type: "signups",
    id: "signup",
    attributes: { provider: "github", suggestedName: "octocat" },
};

describe("WelcomePage", () => {
    it("suggests the provider's name and creates the account", async () => {
        const sent = fakeApi({
            "GET /me": () => LOGGED_OUT,
            "GET /auth/signup": () => ({ data: SIGNUP }),
            "POST /auth/signup": (body) => ({ data: account((body as { displayName: string }).displayName) }),
        });
        renderSite("/welcome?return=/");

        const name = await screen.findByLabelText("Display name");
        expect(name).toHaveValue("octocat");
        await userEvent.clear(name);
        await userEvent.type(name, "Octo");
        await userEvent.click(screen.getByRole("button", { name: "Create my account" }));

        expect(await screen.findByText("Welcome back, Octo!")).toBeInTheDocument();
        expect(sent).toContainEqual({ route: "POST /auth/signup", body: { displayName: "Octo" } });
    });

    it("shows a name taken, then the server's reason for a bad one", async () => {
        let attempt = 0;
        fakeApi({
            "GET /me": () => LOGGED_OUT,
            "GET /auth/signup": () => ({ data: SIGNUP }),
            "POST /auth/signup": () =>
                ++attempt === 1
                    ? { status: 409, error: "Display name taken" }
                    : { status: 400, error: "Only letters, digits, spaces, _ and -" },
        });
        renderSite("/welcome");

        const submit = await screen.findByRole("button", { name: "Create my account" });
        await userEvent.click(submit);
        expect(await screen.findByRole("alert")).toHaveTextContent("Another player already has that name.");
        await userEvent.click(submit);
        expect(await screen.findByRole("alert")).toHaveTextContent("Only letters, digits, spaces, _ and -");
    });

    it("sends an expired signup back to the login", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT, "GET /auth/signup": () => ({ status: 404, error: "No signup" }) });
        renderSite("/welcome?return=/settings");

        expect(await screen.findByText("This signup has expired.")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Log in again" })).toHaveAttribute("href", "/login?return=%2Fsettings");
    });
});
