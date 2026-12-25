import { useState, type CSSProperties } from "react";
import { constructionName, IslandNewsKind, type AttackSummary, type IslandNews, type PlayerInfo } from "@skywar/common";
import { cssColor, playerColor, tintColor } from "../colors.ts";
import { useGame } from "../gameContext.ts";
import { countTypes, playerName } from "../report.ts";
import { FightReport } from "./FightReport.tsx";

/** A block of lines under a heading, e.g. the air phase of an attack */
interface NewsSection {
    heading?: string;
    lines: string[];
}

/** How a news item is shown: who it is about, its title and its text */
interface NewsCard {
    playerId: number | null;
    title: string;
    sections: NewsSection[];
    attack?: AttackSummary;
}

/** archive/com/Lang.hx NOTHING_HAPPEN */
const NOTHING_HAPPENED = "Nothing happened.";

/** @returns the ships lost, e.g. "2 Apicopter, 1 Drakkar" (War.getCasualty) */
function losses(name: string, types: AttackSummary["attackerLosses"] | AttackSummary["buildingLosses"]): string {
    return `${name} lost ${countTypes(types)}.`;
}

function inhabitantsLost(name: string, attack: AttackSummary): string {
    const n = attack.populationLosses;
    const people = `${n.toString()} inhabitant${n > 1 ? "s" : ""}`;
    // Lang.hx ATTACK_CASUALTY_POP2 and ATTACK_CASUALTY_POP
    return attack.populationDamage > 0
        ? `${name} lost ${people} (${attack.populationDamage.toString()} damage).`
        : `${name} lost ${people}.`;
}

/** The air and ground phases of an attack (archive/client/jeu/src/inter/pan/War.hx, `_Attack`) */
function attackSections(attack: AttackSummary, players: readonly PlayerInfo[]): NewsSection[] {
    const attacker = playerName(players, attack.attackerId, "The attacker");
    const defender = playerName(players, attack.defenderId, "The island");
    const sections: NewsSection[] = [];

    const air: string[] = [];
    if (attack.attackerDamage > 0) air.push(`${attacker} deals ${attack.attackerDamage.toString()} damage.`);
    if (attack.defenderDamage > 0) air.push(`${defender} deals ${attack.defenderDamage.toString()} damage.`);
    if (attack.defenderLosses.length > 0) air.push(losses(defender, attack.defenderLosses));
    if (attack.attackerLosses.length > 0) air.push(losses(attacker, attack.attackerLosses));
    if (air.length > 0) sections.push({ heading: "Air phase", lines: air });

    const ground: string[] = [];
    const buildingDamage = attack.buildingDamage + attack.yardDamage;
    if (attack.towerDamage > 0) ground.push(`The defence deals ${attack.towerDamage.toString()} damage.`);
    if (buildingDamage > 0) ground.push(`The buildings lost ${buildingDamage.toString()} structure points.`);
    if (attack.buildingLosses.length > 0) ground.push(losses(defender, attack.buildingLosses));
    if (attack.populationLosses > 0) ground.push(inhabitantsLost(defender, attack));
    if (ground.length > 0) sections.push({ heading: "Ground phase", lines: ground });

    return sections;
}

/** An Archimortar shot (War.hx, `_Archimortar`) */
function archimortarSections(attack: AttackSummary, players: readonly PlayerInfo[]): NewsSection[] {
    const defender = playerName(players, attack.defenderId, "The island");
    const buildingDamage = attack.buildingDamage + attack.yardDamage;
    if (buildingDamage === 0 && attack.populationLosses === 0) return [];
    const lines: string[] = [];
    if (attack.towerDamage > 0) lines.push(`The defence deals ${attack.towerDamage.toString()} damage.`);
    if (buildingDamage > 0) lines.push(`The buildings lost ${buildingDamage.toString()} structure points.`);
    if (attack.buildingLosses.length > 0) lines.push(losses(defender, attack.buildingLosses));
    if (attack.populationLosses > 0) lines.push(inhabitantsLost(defender, attack));
    return [{ heading: "Archimortar", lines }];
}

/** @returns what a news item says (archive/client/jeu/src/inter/pan/War.hx display) */
export function newsCard(news: IslandNews, players: readonly PlayerInfo[]): NewsCard {
    switch (news.kind) {
        case IslandNewsKind.ATTACK:
            return {
                playerId: news.attack.attackerId,
                title: `${playerName(players, news.attack.attackerId, "A player")} attacks!`,
                sections: attackSections(news.attack, players),
                attack: news.attack,
            };
        case IslandNewsKind.ARCHIMORTAR:
            return {
                playerId: news.attack.attackerId,
                title: `${playerName(players, news.attack.attackerId, "A player")} attacks!`,
                sections: archimortarSections(news.attack, players),
                attack: news.attack,
            };
        case IslandNewsKind.COLONIZE:
            return {
                playerId: news.playerId,
                title: "Colonisation",
                sections: [
                    { lines: [`${playerName(players, news.playerId, "A player")} takes control of the island!`] },
                ],
            };
        case IslandNewsKind.DEFEAT:
            return {
                playerId: news.ownerId,
                title: "Defeat",
                sections: [
                    {
                        lines: [
                            `${playerName(players, news.ownerId, "A player")} lost control of the island!`,
                            `It was razed by ${playerName(players, news.playerId, "a player")}.`,
                        ],
                    },
                ],
            };
        case IslandNewsKind.STARVATION:
            return { playerId: null, title: "Famine", sections: [{ lines: ["An inhabitant starved."] }] };
        case IslandNewsKind.NEW_SHIP:
            return {
                playerId: null,
                title: "Ship finished",
                sections: [{ lines: [`${constructionName(news.ship)} is ready.`] }],
            };
        case IslandNewsKind.NEW_BUILDING:
            return {
                playerId: null,
                title: "Building finished",
                sections: [{ lines: [`The ${constructionName(news.building)} is working.`] }],
            };
    }
}

/** "14:05 [23]": the time and the day of the month, as the original (War.hx) */
export function newsDate(ms: number): string {
    const date = new Date(ms);
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${pad(date.getHours())}:${pad(date.getMinutes())} [${pad(date.getDate())}]`;
}

/** The grey band of slotAttack, before War.hx setTitleColor tints it */
const BAND_GREY = 0x666666;

/** @returns the attacker's colours: the band tinted with Col.setColor, the title in the colour itself */
function cardColors(color: number): CSSProperties {
    return { "--player": cssColor(color), "--band": cssColor(tintColor(BAND_GREY, color)) } as CSSProperties;
}

function Card({ news, onReport }: { news: IslandNews; onReport: (attack: AttackSummary) => void }) {
    const { gameInfo } = useGame();
    const { startTime, tickDuration, players } = gameInfo.attributes;
    const card = newsCard(news, players);
    const { attack } = card;
    return (
        <li className="war-card" style={card.playerId === null ? undefined : cardColors(playerColor(card.playerId))}>
            <header>
                <h3>{card.title}</h3>
                <time>{newsDate(startTime + news.tick * tickDuration * 1000)}</time>
            </header>
            {card.sections.length === 0 ? (
                <p>{NOTHING_HAPPENED}</p>
            ) : (
                card.sections.map((section, i) => (
                    <section key={i}>
                        {section.heading && <h4>{section.heading}</h4>}
                        {section.lines.map((line, j) => (
                            <p key={j}>{line}</p>
                        ))}
                    </section>
                ))
            )}
            {attack && (
                <button
                    className="report-btn"
                    onClick={() => {
                        onReport(attack);
                    }}
                >
                    Report
                </button>
            )}
        </li>
    );
}

/**
 * What happened on the island, newest first, one card per news item; an attack opens its report
 * (archive/client/jeu/src/inter/pan/War.hx)
 */
export function WarPanel({ events }: { events: IslandNews[] }) {
    const { gameInfo } = useGame();
    const [report, setReport] = useState<AttackSummary | null>(null);
    if (report) {
        return (
            <FightReport
                attack={report}
                players={gameInfo.attributes.players}
                onClose={() => {
                    setReport(null);
                }}
            />
        );
    }
    if (events.length === 0) return <p className="news-empty">Nothing happened yet</p>;
    return (
        <ul className="war-panel">
            {events
                .map((news, i) => ({ news, key: i }))
                .reverse()
                .map(({ news, key }) => (
                    <Card key={key} news={news} onReport={setReport} />
                ))}
        </ul>
    );
}
