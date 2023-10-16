import Lang from "Common/Lang";
import winston from "winston";
import { Utils } from "./Utils";
import seedrandom from "seedrandom";
import { GameConfig } from "./GameLogic";
import Island, { IslandBuilder } from "./Island";

const logger = winston.loggers.get("skywar").child({ moduleName: "WorldGenerator" });

export default class WorldGenerator {
    /**
    * Generate random world
    * This will create islands and players
    * TODO: move this to separate class
    */
    generate(rng: seedrandom.PRNG, config: GameConfig): { islands: Island[], mapWidth: number, mapHeight: number } {
        logger.info("generating world");

        let islands: Island[] = [];

        let availableNames = [...Lang.ISLANDS];

        // START island generation
        // TODO move this to separate class
        // TODO random number of islands (check if random or fixed)
        // This is original algorithm from Skywar game
        let list: { x: number, y: number, seed: string, range: number }[] = [];
        list.push({ x: 0, y: 0, seed: Utils.randSeed(rng), range: 0 });
        let planetMax = config.MAX_ISLANDS * 2 + 1;

        let ray = 200;
        let tol = 35; // min dist between islands
        let to = 0;
        let malus = 0;
        let maxRange = 2;
        while (list.length < planetMax) {
            let base = list[Utils.randInt(rng, 0, list.length - 1)];
            let a = rng.quick() * 6.28; // Math.PI * 2;
            let x = base.x + Math.cos(a) * ray;
            let y = base.y + Math.sin(a) * ray;
            let flInsert = true;
            if (base.range < maxRange) {
                for (let pl of list) {
                    let dx = pl.x - x;
                    let dy = pl.y - y;
                    let dist = Math.sqrt(dx * dx + dy * dy);
                    let dif = Math.abs(dist - ray);
                    if (dif > tol && dist < 300) {
                        flInsert = false;
                        break;
                    }
                }
                if (flInsert) {
                    list.push({ x: x, y: y, seed: Utils.randSeed(rng), range: base.range + 1 });
                    to = 0;
                }
            }
            if (to++ > 180) {
                maxRange++;
            }
        }

        let margin = 80;
        let xMin = 0.0;
        let xMax = 0.0;
        let yMin = 0.0;
        let yMax = 0.0;
        for (let pl of list) {
            xMin = Math.min(xMin, pl.x);
            xMax = Math.max(xMax, pl.x);
            yMin = Math.min(yMin, pl.y);
            yMax = Math.max(yMax, pl.y);
        }
        let ww = Math.round(xMax + 2 * margin - xMin);
        let hh = Math.round(yMax + 2 * margin - yMin);
        let dw = 0.0;
        let dh = 0.0;
        if (ww < config.WORLD_WIDTH) dw = config.WORLD_WIDTH - ww;
        if (hh < config.WORLD_HEIGHT) dh = (config.WORLD_HEIGHT - config.INTER_BH) - hh;
        for (let pl of list) {
            pl.x += Math.round(dw * 0.5 + margin - xMin);
            pl.y += Math.round(dh * 0.5 + margin - yMin);
        }
        ww += Math.round(dw);
        hh += Math.round(dh);

        let mapWidth = ww;
        let mapHeight = hh;
        logger.debug("xMin", xMin, "xMax", xMax, "yMin", yMin, "yMax", yMax, "ww", ww, "hh", hh, "dw", dw, "dh", dh);
        logger.debug("Generated ", list.length, " islands");

        let builder = new IslandBuilder(Utils.randSeed(rng));
        for (let pl of list) {
            let island = builder.generate(pl.x, pl.y);
            island.dirty = true;

            islands.push(island);
            logger.debug("Created island " + island.name + " at " + island.x + "," + island.y);
        }


        // END island generation


        return { islands, mapWidth, mapHeight };
    }

}