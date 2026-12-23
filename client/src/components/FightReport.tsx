import { useEffect, useState } from "react";
import {
    constructionName,
    type AttackSummary,
    type BuildingType,
    type FightActor,
    type FightEvent,
    type FightInfo,
    type PlayerInfo,
    type ShipType,
} from "@skywar/common";
import { remote } from "../remote.ts";

function nameOf(players: readonly PlayerInfo[], id: number | null): string {
    return players.find((p) => p.id === id)?.name ?? "nobody";
}

/** "2 Apicopter, 1 Drakkar" */
function countTypes(types: readonly (BuildingType | ShipType)[]): string {
    if (types.length === 0) return "none";
    const counts = new Map<BuildingType | ShipType, number>();
    for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1);
    return [...counts].map(([type, n]) => `${n.toString()} ${constructionName(type)}`).join(", ");
}

/** The summary of an attack (`DataAttack`), as the original's war panel lists it */
function Summary({ attack, players }: { attack: AttackSummary; players: readonly PlayerInfo[] }) {
    return (
        <dl className="attack-summary">
            <dt>Attacker</dt>
            <dd>{nameOf(players, attack.attackerId)}</dd>
            <dt>Defender</dt>
            <dd>{nameOf(players, attack.defenderId)}</dd>
            <dt>Damage by the attacker</dt>
            <dd>{attack.attackerDamage}</dd>
            <dt>Damage by the defending ships</dt>
            <dd>{attack.defenderDamage}</dd>
            <dt>Damage by towers and inhabitants</dt>
            <dd>{attack.towerDamage}</dd>
            <dt>Ships lost by the attacker</dt>
            <dd>{countTypes(attack.attackerLosses)}</dd>
            <dt>Ships lost by the defender</dt>
            <dd>{countTypes(attack.defenderLosses)}</dd>
            <dt>Damage to buildings</dt>
            <dd>{attack.buildingDamage + attack.yardDamage}</dd>
            <dt>Buildings destroyed</dt>
            <dd>{countTypes(attack.buildingLosses)}</dd>
            <dt>Inhabitants killed</dt>
            <dd>{attack.populationLosses}</dd>
        </dl>
    );
}

function actorName(fight: FightInfo, actor: FightActor): string {
    switch (actor.kind) {
        case "unit": {
            const unit = fight.attributes.units.find((u) => u.id === actor.id);
            return unit ? `${constructionName(unit.type)} #${unit.id.toString()}` : `unit #${actor.id.toString()}`;
        }
        case "building": {
            const building = fight.attributes.buildings.find((b) => b.id === actor.id);
            return building ? constructionName(building.type) : "a building";
        }
        case "population":
            return "the inhabitants";
        case "stakes":
            return "the stakes";
    }
}

function eventLines(fight: FightInfo, event: FightEvent): string[] {
    switch (event.kind) {
        case "assault":
        case "stakes":
            return event.assaults.map(
                (a) => `${actorName(fight, a.source)} hits ${actorName(fight, a.target)} for ${a.damage.toString()}`,
            );
        case "flower":
            return event.assaults.map((a) => `${actorName(fight, a.source)} infects ${actorName(fight, a.target)}`);
        case "destroy":
            return [`Destroyed: ${event.actors.map((a) => actorName(fight, a)).join(", ")}`];
    }
}

/** The fight history, step by step, as text */
function History({ fightId }: { fightId: number }) {
    const [fight, setFight] = useState<FightInfo | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        const controller = new AbortController();
        remote
            .getFight(fightId, controller.signal)
            .then(setFight)
            .catch((err: unknown) => {
                if (!controller.signal.aborted) setError(err instanceof Error ? err.message : String(err));
            });
        return () => {
            controller.abort();
        };
    }, [fightId]);
    if (error) return <p className="fight-error">{error}</p>;
    if (!fight) return <p>Loading the fight...</p>;
    return (
        <ol className="fight-history">
            {fight.attributes.history.map((event, step) => (
                <li key={step}>
                    <ul>
                        {eventLines(fight, event).map((line, i) => (
                            <li key={i}>{line}</li>
                        ))}
                    </ul>
                </li>
            ))}
        </ol>
    );
}

/**
 * The report of an attack: its summary and, when the server kept it, the whole fight
 * (archive/client/jeu/src/inter/pan/War.hx, a text version of Fight.hx)
 */
export function FightReport({
    attack,
    players,
    onClose,
}: {
    attack: AttackSummary;
    players: readonly PlayerInfo[];
    onClose: () => void;
}) {
    return (
        <div className="fight-report">
            <button className="close-report" aria-label="Close the report" onClick={onClose}>
                ×
            </button>
            <h2>Attack report</h2>
            <Summary attack={attack} players={players} />
            {attack.fightId !== null && <History fightId={attack.fightId} />}
        </div>
    );
}
