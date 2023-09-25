import { PRNG } from "seedrandom"

export namespace Utils {

    export function randInt(rng: PRNG, min: number, max: number): number {
        return Math.floor(rng.quick() * (max - min + 1)) + min;
    }

    export function randSeed(rng: PRNG): string {
        return rng.quick().toString(36).substring(2);
    }
}