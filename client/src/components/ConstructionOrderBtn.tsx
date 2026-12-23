import type { ConstructionOrder, Technology } from "@skywar/common";
import { asset } from "../assets.ts";
import { useHint } from "../hint.ts";
import { lackText } from "../lacks.ts";
import { ConstructionHint } from "./ConstructionHint.tsx";

/**
 * A construction in a build menu, with what it does in its hint. When it cannot be ordered it is greyed
 * out, does nothing when clicked, and its hint says why.
 */
export function ConstructionOrderBtn({
    img,
    order,
    technologies = [],
    extraReasons = [],
    onSelect,
}: {
    img: string;
    order: ConstructionOrder;
    /** The player's technologies, for the stats of a ship */
    technologies?: readonly Technology[];
    /** Reasons known only to the client, such as the selected tile */
    extraReasons?: string[];
    onSelect: (order: ConstructionOrder) => void;
}) {
    const reasons = [...order.lacks.map(lackText), ...extraReasons];
    const available = reasons.length === 0;
    const hint = useHint(<ConstructionHint type={order.type} technologies={technologies} lacks={reasons} />, {
        force: true,
    });
    return (
        <div
            className={"construction-order" + (available ? "" : " unavailable")}
            aria-disabled={!available}
            aria-description={available ? undefined : reasons.join("\n")}
            {...hint}
            onClick={() => {
                if (available) onSelect(order);
            }}
        >
            <img className="cadre" alt="" src={asset("ui/race0/panel/cadre_construction.png")} />
            <img className="img" alt={order.type} src={img} />
            <ul className="cost">
                {order.cost.material > 0 && (
                    <li className="material">
                        <span>{order.cost.material}</span>
                    </li>
                )}
                {order.cost.ether > 0 && (
                    <li className="ether">
                        <span>{order.cost.ether}</span>
                    </li>
                )}
                {order.cost.population > 0 && (
                    <li className="population">
                        <span>{order.cost.population}</span>
                    </li>
                )}
            </ul>
        </div>
    );
}
