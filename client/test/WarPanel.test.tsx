import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
    BuildingType,
    IslandNewsKind,
    ShipType,
    type AttackNews,
    type AttackSummary,
    type IslandNews,
} from "@skywar/common";
import { newsCard, newsDate, WarPanel } from "../src/components/WarPanel.tsx";
import { remote } from "../src/remote.ts";
import { gameInfo, PLAYER } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

const ENEMY = { ...PLAYER, id: 1, name: "Enemy" };
const players = [PLAYER, ENEMY];

const quiet: AttackSummary = {
    fightId: 3,
    attackerId: 1,
    defenderId: 0,
    attackerDamage: 0,
    defenderDamage: 0,
    towerDamage: 0,
    attackerLosses: [],
    defenderLosses: [],
    buildingDamage: 0,
    yardDamage: 0,
    buildingLosses: [],
    populationDamage: 0,
    populationLosses: 0,
};

const attackNews = (attack: Partial<AttackSummary>, kind: AttackNews["kind"] = IslandNewsKind.ATTACK): IslandNews => ({
    tick: 1,
    kind,
    attack: { ...quiet, ...attack },
});

describe("newsCard", () => {
    it("splits an attack into its air and ground phases", () => {
        const card = newsCard(
            attackNews({
                attackerDamage: 30,
                defenderDamage: 12,
                defenderLosses: [ShipType.APICOPTER, ShipType.APICOPTER],
                towerDamage: 4,
                buildingDamage: 10,
                yardDamage: 5,
                buildingLosses: [BuildingType.FARM],
                populationDamage: 25,
                populationLosses: 2,
            }),
            players,
        );
        expect(card.title).toBe("Enemy attacks!");
        expect(card.playerId).toBe(1);
        expect(card.sections).toEqual([
            {
                heading: "Air phase",
                lines: ["Enemy deals 30 damage.", "Tester deals 12 damage.", "Tester lost 2 Apicopter."],
            },
            {
                heading: "Ground phase",
                lines: [
                    "The defence deals 4 damage.",
                    "The buildings lost 15 structure points.",
                    "Tester lost 1 Farm.",
                    "Tester lost 2 inhabitants (25 damage).",
                ],
            },
        ]);
    });

    it("leaves out the phases where nothing happened", () => {
        expect(newsCard(attackNews({}), players).sections).toEqual([]);
        expect(newsCard(attackNews({ populationLosses: 1 }), players).sections).toEqual([
            { heading: "Ground phase", lines: ["Tester lost 1 inhabitant."] },
        ]);
    });

    it("describes an Archimortar shot", () => {
        const card = newsCard(attackNews({ buildingDamage: 22 }, IslandNewsKind.ARCHIMORTAR), players);
        expect(card.sections).toEqual([{ heading: "Archimortar", lines: ["The buildings lost 22 structure points."] }]);
    });

    it("names the players of a colonisation and a defeat", () => {
        expect(newsCard({ tick: 1, kind: IslandNewsKind.COLONIZE, playerId: 1 }, players)).toMatchObject({
            playerId: 1,
            title: "Colonisation",
            sections: [{ lines: ["Enemy takes control of the island!"] }],
        });
        expect(newsCard({ tick: 1, kind: IslandNewsKind.DEFEAT, playerId: 1, ownerId: 0 }, players)).toMatchObject({
            playerId: 0,
            title: "Defeat",
            sections: [{ lines: ["Tester lost control of the island!", "It was razed by Enemy."] }],
        });
    });
});

describe("newsDate", () => {
    it("shows the time and the day of the month", () => {
        expect(newsDate(new Date(2026, 11, 3, 9, 5).getTime())).toBe("09:05 [03]");
    });
});

describe("WarPanel", () => {
    it("colours an attack card with the attacker's colour and opens its report", async () => {
        vi.spyOn(remote, "getFight").mockReturnValue(new Promise(() => undefined));
        renderWithGame(<WarPanel events={[attackNews({ attackerDamage: 3 })]} />, {
            gameInfo: gameInfo({ players }),
        });
        const card = document.querySelector<HTMLElement>(".war-card")!;
        expect(card.style.getPropertyValue("--player")).toBe("#af88ff");
        // The grey band under Col.setColor: 0x66 + 0xaf - 0xff, 0x66 + 0x88 - 0xff < 0, 0x66 + 0xff - 0xff
        expect(card.style.getPropertyValue("--band")).toBe("#160066");
        await userEvent.click(screen.getByRole("button", { name: "Report" }));
        expect(screen.getByRole("heading", { name: "Attack report" })).toBeInTheDocument();
    });

    it("says when an attack did nothing", () => {
        renderWithGame(<WarPanel events={[attackNews({})]} />, { gameInfo: gameInfo({ players }) });
        expect(screen.getByText("Nothing happened.")).toBeInTheDocument();
    });
});
