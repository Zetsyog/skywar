import { type ConstructionOrder, type EffectContext, type Technology } from "@skywar/common";
import { asset } from "../assets.ts";
import { useHint } from "../hint.ts";
import { lackText } from "../lacks.ts";
import { ConstructionHint } from "./ConstructionHint.tsx";
import { ConstructionPic } from "./ConstructionPic.tsx";

/**
 * A construction in a build menu, with what it does in its hint, and what it would wait for in the yard. When it cannot be ordered it does nothing
 * when clicked, and its hint says why; it is drawn as the others, as the original never greys a slot out, unless
 * `greyed`: one listed although a building is missing, which the original leaves out.
 */
export function ConstructionOrderBtn({
    order,
    technologies = [],
    greyed = false,
    context,
    onSelect,
}: {
    order: ConstructionOrder;
    /** The player's technologies, for the stats of a ship */
    technologies?: readonly Technology[];
    greyed?: boolean;
    /** Where a building would stand, for what it brings there */
    context?: EffectContext;
    onSelect: (order: ConstructionOrder) => void;
}) {
    const { type } = order;
    const reasons = order.lacks.map(lackText);
    const available = reasons.length === 0;
    const hint = useHint(
        <ConstructionHint
            type={type}
            technologies={technologies}
            lacks={reasons}
            waits={order.waits.map(lackText)}
            context={context}
        />,
        {
            force: true,
        },
    );
    return (
        <div
            className={greyed ? "construction-order greyed" : "construction-order"}
            aria-disabled={!available}
            aria-description={available ? undefined : reasons.join("\n")}
            {...hint}
            onClick={() => {
                if (available) onSelect(order);
            }}
        >
            <img className="cadre" alt="" src={asset("ui/race0/panel/cadre_construction.png")} />
            <ConstructionPic type={type} />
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
