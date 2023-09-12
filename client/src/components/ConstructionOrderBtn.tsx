import { ConstructionOrder } from "Skywar/Data";

export default function ConstructionOrderBtn({ order, onSelect }: { order: ConstructionOrder, onSelect: (order: ConstructionOrder) => void }) {
    let img = window.location.origin + "/assets/ship/square/" + order.type + ".png";
    let cadre = window.location.origin + "/assets/ui/race0/panel/cadre_construction.png";

    function handleClick(e: React.MouseEvent) {
        onSelect(order);
    }

    return <div className="construction-order" onClick={handleClick}>
        <img className="cadre" src={cadre}></img>
        <img className="img" src={img}></img>
        <ul className="cost">
            {order.materialCost > 0 && <li className="material"><span>{order.materialCost}</span></li>}
            {order.etherCost > 0 && <li className="ether"><span>{order.etherCost}</span></li>}
            {order.populationCost > 0 && <li className="population"><span>{order.populationCost}</span></li>}
        </ul>

    </div>
}