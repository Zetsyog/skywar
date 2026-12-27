import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { SessionInfo } from "@skywar/common";
import { account, fakeApi, identity, loginOptions, renderSite, session } from "./fakeApi.tsx";

const PROVIDERS = loginOptions([
    { id: "github", label: "GitHub" },
    { id: "discord", label: "Discord" },
]);

describe("SettingsPage", () => {
    it("keeps the last identity from being unlinked", async () => {
        fakeApi({
            "GET /me": () => ({ data: account() }),
            "GET /auth/providers": () => ({ data: PROVIDERS }),
            "GET /me/identities": () => ({ data: [identity("github", "42", "alice-gh")] }),
            "GET /me/sessions": () => ({ data: [] }),
        });
        renderSite("/settings");

        expect(await screen.findByText("alice-gh")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Unlink" })).toBeDisabled();
        expect(screen.getByRole("link", { name: "Link a Discord account" })).toHaveAttribute(
            "href",
            "/api/auth/link/discord",
        );
    });

    it("unlinks an identity when there are others", async () => {
        let identities = [identity("github", "42", "alice-gh"), identity("discord", "7", "alice-dc")];
        const sent = fakeApi({
            "GET /me": () => ({ data: account() }),
            "GET /auth/providers": () => ({ data: PROVIDERS }),
            "GET /me/identities": () => ({ data: identities }),
            "DELETE /me/identities/discord/7": () => {
                identities = identities.slice(0, 1);
                return { data: [] };
            },
            "GET /me/sessions": () => ({ data: [] }),
        });
        renderSite("/settings");

        const row = (await screen.findByText("alice-dc")).closest("li")!;
        await userEvent.click(within(row as HTMLElement).getByRole("button", { name: "Unlink" }));

        expect(await screen.findByRole("button", { name: "Unlink" })).toBeDisabled();
        expect(screen.queryByText("alice-dc")).not.toBeInTheDocument();
        expect(sent.map((r) => r.route)).toContain("DELETE /me/identities/discord/7");
    });

    it("says which account a link added, or why it failed", async () => {
        fakeApi({
            "GET /me": () => ({ data: account() }),
            "GET /auth/providers": () => ({ data: PROVIDERS }),
            "GET /me/identities": () => ({ data: [] }),
            "GET /me/sessions": () => ({ data: [] }),
        });
        renderSite("/settings?linked=discord");
        expect(await screen.findByText("Your Discord account is linked.")).toBeInTheDocument();
    });

    it("refuses a link another player owns", async () => {
        fakeApi({
            "GET /me": () => ({ data: account() }),
            "GET /me/identities": () => ({ data: [] }),
            "GET /me/sessions": () => ({ data: [] }),
        });
        renderSite("/settings?error=taken");
        expect(await screen.findByRole("alert")).toHaveTextContent("already linked to another player");
    });

    it("revokes a session, and every other one", async () => {
        let sessions: SessionInfo[] = [session("1", true), session("2", false, "Chrome"), session("3", false, null)];
        const sent = fakeApi({
            "GET /me": () => ({ data: account() }),
            "GET /me/identities": () => ({ data: [] }),
            "GET /me/sessions": () => ({ data: sessions }),
            "DELETE /me/sessions/2": () => {
                sessions = sessions.filter((s) => s.id !== "2");
                return { data: [] };
            },
            "DELETE /me/sessions": () => {
                sessions = sessions.filter((s) => s.attributes.current);
                return { data: [] };
            },
        });
        renderSite("/settings");

        expect(await screen.findByText("This browser")).toBeInTheDocument();
        const chrome = screen.getByText("Chrome").closest("li") as HTMLElement;
        await userEvent.click(within(chrome).getByRole("button", { name: "Log out" }));
        expect(await screen.findByText("Unknown browser")).toBeInTheDocument();
        expect(screen.queryByText("Chrome")).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Log out every other browser" }));
        expect(await screen.findByText("Firefox")).toBeInTheDocument();
        await expect.poll(() => screen.queryByText("Unknown browser")).toBeNull();
        expect(screen.queryByRole("button", { name: "Log out every other browser" })).not.toBeInTheDocument();
        expect(sent.map((r) => r.route)).toEqual(
            expect.arrayContaining(["DELETE /me/sessions/2", "DELETE /me/sessions"]),
        );
    });

    it("renames the account, and shows a name taken", async () => {
        const sent = fakeApi({
            "GET /me": () => ({ data: account("Alice") }),
            "GET /me/identities": () => ({ data: [] }),
            "GET /me/sessions": () => ({ data: [] }),
            "PATCH /me": (body) => {
                const { displayName } = body as { displayName: string };
                return displayName === "Bob"
                    ? { status: 409, error: "Display name taken" }
                    : { data: account(displayName) };
            },
        });
        renderSite("/settings");

        const name = await screen.findByLabelText("Display name");
        await userEvent.clear(name);
        await userEvent.type(name, "Bob");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Another player already has that name.");

        await userEvent.clear(name);
        await userEvent.type(name, "Alicia");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(await screen.findByText("Your name is now Alicia.")).toBeInTheDocument();
        // The header shows the new name too
        expect(document.querySelector(".site-player")).toHaveTextContent("Alicia");
        expect(sent).toContainEqual({ route: "PATCH /me", body: { displayName: "Alicia" } });
    });

    it("logs out", async () => {
        let loggedIn = true;
        fakeApi({
            "GET /me": () => (loggedIn ? { data: account() } : { status: 401, error: "Not logged in" }),
            "GET /me/identities": () => ({ data: [] }),
            "GET /me/sessions": () => ({ data: [] }),
            "POST /auth/logout": () => {
                loggedIn = false;
                return { data: [] };
            },
        });
        const { router } = renderSite("/settings");

        const box = (await screen.findByRole("heading", { name: "Log out" })).closest("section")!;
        await userEvent.click(within(box).getByRole("button", { name: "Log out" }));
        expect(await screen.findByRole("link", { name: "Log in to play" })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe("/");
    });
});
