import { useTranslation } from "react-i18next";
import { useGame } from "../gameContext.ts";
import { formatShortDuration, ticksToMs } from "../time.ts";

/**
 * How old the buildings shown are, when the island is out of sight and they are what the player remembers
 * (docs/VISION.md)
 */
export function IslandMemory({ seenAt }: { seenAt: number | null }) {
    const { gameInfo } = useGame();
    const { t } = useTranslation("client");
    if (seenAt === null) return null;
    const age = ticksToMs(gameInfo, Math.max(0, gameInfo.attributes.currentTime - seenAt));
    return <p className="island-memory">{t("island.outOfSight", { age: formatShortDuration(age) })}</p>;
}
