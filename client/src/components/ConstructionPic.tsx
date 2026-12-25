import type { HTMLAttributes } from "react";
import { buildingSize, isShipType, type BuildingType, type ShipType } from "@skywar/common";
import { asset } from "../assets.ts";

/**
 * The 76×76 picture of a building or ship, as the `pic` clip of the original `slotBld`: a ship's vignette
 * (`mcShipVig`), or the island sprite of a building (`mcBuilding`) standing on grass. The original build menu
 * and yard both draw it (archive/client/jeu/src/inter/pan/ConstructBuilding.hx, Yard.hx).
 */
export function ConstructionPic({
    type,
    className,
    ...props
}: { type: ShipType | BuildingType } & HTMLAttributes<HTMLDivElement>) {
    const classNames = ["construction-pic"];
    let src: string;
    if (isShipType(type)) {
        classNames.push("ship");
        src = `ship/square/${type}.png`;
    } else {
        classNames.push("building");
        if (buildingSize(type) === 2) classNames.push("big");
        src = `island/buildings/${type}.png`;
    }
    if (className) classNames.push(className);
    return (
        <div className={classNames.join(" ")} {...props}>
            <img alt={type} src={asset(src)} />
        </div>
    );
}
