import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LogoLink } from "../src/components/LogoLink.tsx";

describe("LogoLink", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("leads to the website, and stays in the game when the player says no", () => {
        const confirm = vi.fn().mockReturnValue(false);
        vi.stubGlobal("confirm", confirm);
        render(<LogoLink />);
        const link = screen.getByRole("link", { name: "Back to the website" });
        expect(link).toHaveAttribute("href", "/");
        // dispatchEvent answers false when the click was cancelled
        expect(fireEvent.click(link)).toBe(false);
        expect(confirm).toHaveBeenCalledWith("Leave the game and go back to the website?");
    });
});
