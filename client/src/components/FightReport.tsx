import { lazy, Suspense, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
    constructionName,
    type AttackSummary,
    type FightActor,
    type FightEvent,
    type FightInfo,
    type PlayerInfo,
} from "@skywar/common";
import { t } from "../i18n.ts";
import { remote } from "../remote.ts";
import { countTypes, playerName } from "../report.ts";

/** Loaded when first opened: it brings the Pixi renderer with it */
const FightReplay = lazy(async () => ({ default: (await import("./FightReplay.tsx")).FightReplay }));

/** The summary of an attack (`DataAttack`), as the original's war panel lists it */
function Summary({ attack, players }: { attack: AttackSummary; players: readonly PlayerInfo[] }) {
    const { t } = useTranslation("client");
    return (
        <dl className="attack-summary">
            <dt>{t("fight.attacker")}</dt>
            <dd>{playerName(players, attack.attackerId)}</dd>
            <dt>{t("fight.defender")}</dt>
            <dd>{playerName(players, attack.defenderId)}</dd>
            <dt>{t("fight.attackerDamage")}</dt>
            <dd>{attack.attackerDamage}</dd>
            <dt>{t("fight.defenderDamage")}</dt>
            <dd>{attack.defenderDamage}</dd>
            <dt>{t("fight.towerDamage")}</dt>
            <dd>{attack.towerDamage}</dd>
            <dt>{t("fight.attackerLosses")}</dt>
            <dd>{countTypes(attack.attackerLosses)}</dd>
            <dt>{t("fight.defenderLosses")}</dt>
            <dd>{countTypes(attack.defenderLosses)}</dd>
            <dt>{t("fight.buildingDamage")}</dt>
            <dd>{attack.buildingDamage + attack.yardDamage}</dd>
            <dt>{t("fight.buildingLosses")}</dt>
            <dd>{countTypes(attack.buildingLosses)}</dd>
            <dt>{t("fight.populationLosses")}</dt>
            <dd>{attack.populationLosses}</dd>
        </dl>
    );
}

function actorName(fight: FightInfo, actor: FightActor): string {
    switch (actor.kind) {
        case "unit": {
            const unit = fight.attributes.units.find((u) => u.id === actor.id);
            return unit
                ? t("fight.unit", { name: constructionName(unit.type), id: unit.id })
                : t("fight.unknownUnit", { id: actor.id });
        }
        case "building": {
            const building = fight.attributes.buildings.find((b) => b.id === actor.id);
            return building ? constructionName(building.type) : t("fight.aBuilding");
        }
        case "population":
            return t("fight.inhabitants");
        case "stakes":
            return t("fight.stakes");
    }
}

function eventLines(fight: FightInfo, event: FightEvent): string[] {
    switch (event.kind) {
        case "assault":
        case "stakes":
            return event.assaults.map((a) =>
                t("fight.hits", {
                    source: actorName(fight, a.source),
                    target: actorName(fight, a.target),
                    damage: a.damage,
                }),
            );
        case "flower":
            return event.assaults.map((a) =>
                t("fight.infects", { source: actorName(fight, a.source), target: actorName(fight, a.target) }),
            );
        case "destroy":
            return [
                t("fight.destroyed", {
                    names: event.actors.map((a) => actorName(fight, a)).join(t("common.separator")),
                }),
            ];
    }
}

/** The fight history, step by step, as text */
function History({ fightId }: { fightId: number }) {
    const { t } = useTranslation("client");
    const [fight, setFight] = useState<FightInfo | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [replaying, setReplaying] = useState(false);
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
    if (!fight) return <p>{t("fight.loading")}</p>;
    return (
        <>
            <button
                className="replay-btn panel-btn"
                onClick={() => {
                    setReplaying(true);
                }}
            >
                {t("fight.replayButton")}
            </button>
            {replaying &&
                // Over the whole game, not only the panel the report is in
                createPortal(
                    <Suspense fallback={<div id="fight-replay">{t("fight.loadingReplay")}</div>}>
                        <FightReplay
                            fight={fight}
                            onClose={() => {
                                setReplaying(false);
                            }}
                        />
                    </Suspense>,
                    document.getElementById("App") ?? document.body,
                )}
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
        </>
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
    const { t } = useTranslation("client");
    return (
        <div className="fight-report">
            <button className="close-report" aria-label={t("fight.close")} onClick={onClose}>
                ×
            </button>
            <h2>{t("fight.title")}</h2>
            <Summary attack={attack} players={players} />
            {attack.fightId !== null && <History fightId={attack.fightId} />}
        </div>
    );
}
