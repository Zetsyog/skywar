import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { IslandMemory } from "../src/components/IslandMemory.tsx";
import { gameInfo } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

describe("IslandMemory", () => {
    it("says how long ago a remembered island was seen", () => {
        // 30 ticks of 5 s
        renderWithGame(<IslandMemory seenAt={10} />, { gameInfo: gameInfo({ currentTime: 40 }) });
        expect(screen.getByText("Out of sight. Last seen 02m 30s ago")).toBeInTheDocument();
    });

    it("says nothing when what is shown is current", () => {
        const { container } = renderWithGame(<IslandMemory seenAt={null} />);
        expect(container.querySelector(".island-memory")).toBeNull();
    });
});
