import type { PRNG } from "seedrandom";

export namespace Utils {
    /**
     * @returns a random integer in [min, max] (both inclusive)
     */
    export function randInt(rng: PRNG, min: number, max: number): number {
        return Math.floor(rng.quick() * (max - min + 1)) + min;
    }

    export function randSeed(rng: PRNG): string {
        return rng.quick().toString(36).substring(2);
    }
}
