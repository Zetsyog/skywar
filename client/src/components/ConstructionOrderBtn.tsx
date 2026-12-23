import type { ConstructionOrder } from "@skywar/common";
import { asset } from "../assets.ts";

export function ConstructionOrderBtn({
    img,
    order,
    onSelect,
}: {
    img: string;
    order: ConstructionOrder;
    onSelect: (order: ConstructionOrder) => void;
}) {
    return (
        <div
            className="construction-order"
            onClick={() => {
                onSelect(order);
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
