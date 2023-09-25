import { ConstructionOrder } from "Common/Data";

export default function ConstructionOrderBtn({ img, order, onSelect }: { img: string, order: ConstructionOrder, onSelect: (order: ConstructionOrder) => void }) {
    let cadre = window.location.origin + "/assets/ui/race0/panel/cadre_construction.png";

    function handleClick(e: React.MouseEvent) {
        onSelect(order);
    }

    return <div className="construction-order" onClick={handleClick}>
        <img className="cadre" src={cadre}></img>
        <img className="img" src={img}></img>
        <ul className="cost">
            {order.cost.material > 0 && <li className="material"><span>{order.cost.material}</span></li>}
            {order.cost.ether > 0 && <li className="ether"><span>{order.cost.ether}</span></li>}
            {order.cost.population > 0 && <li className="population"><span>{order.cost.population}</span></li>}
        </ul>

    </div>
}