import { Assets, ColorMatrixFilter, Rectangle, Texture, type Container } from "pixi.js";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Grid } from "@skywar/common";
import { asset } from "../assets.ts";
import { FOG_COLOR, terrainSprites, type TerrainSprite } from "../isleTerrain.ts";

/** @returns the filter of Col.setPercentColor: the colours blended towards FOG_COLOR by `fog` */
function fogFilter(fog: number): ColorMatrixFilter {
    const filter = new ColorMatrixFilter();
    const keep = 1 - fog;
    const r = ((FOG_COLOR >> 16) & 255) / 255;
    const g = ((FOG_COLOR >> 8) & 255) / 255;
    const b = (FOG_COLOR & 255) / 255;
    filter.matrix = [keep, 0, 0, 0, r * fog, 0, keep, 0, 0, g * fog, 0, 0, keep, 0, b * fog, 0, 0, 0, 1, 0];
    return filter;
}

function croppedTexture(texture: Texture, cropTop: number): Texture {
    if (cropTop === 0) return texture;
    const { x, y, width, height } = texture.frame;
    return new Texture({ source: texture.source, frame: new Rectangle(x, y + cropTop, width, height - cropTop) });
}

/**
 * The island's ground: rock pillars, grass, geysers and edges (isleTerrain.ts). It does not change once
 * drawn, so it is drawn once, filters included, and kept as a texture.
 */
export function IsleTerrain({ grid, seed }: { grid: Grid; seed: number }) {
    const sprites = useMemo(() => terrainSprites(grid, seed), [grid, seed]);
    const urls = useMemo(() => [...new Set(sprites.map((s) => asset(s.path)))], [sprites]);
    const [textures, setTextures] = useState<Record<string, Texture> | null>(null);

    useEffect(() => {
        let alive = true;
        Assets.load<Texture>(urls)
            .then((loaded) => {
                if (alive) setTextures(loaded);
            })
            .catch((err: unknown) => {
                console.error("cannot load the island's ground", err);
            });
        return () => {
            alive = false;
        };
    }, [urls]);

    const views = useMemo(() => {
        if (!textures) return null;
        const filters = new Map<number, ColorMatrixFilter>();
        return sprites.map((s: TerrainSprite) => {
            const texture = textures[asset(s.path)] ?? Texture.EMPTY;
            let filter: ColorMatrixFilter | undefined;
            if (s.fog > 0) {
                filter = filters.get(s.fog) ?? fogFilter(s.fog);
                filters.set(s.fog, filter);
            }
            return { ...s, texture: croppedTexture(texture, s.cropTop), filter };
        });
    }, [sprites, textures]);

    const container = useRef<Container>(null);
    useEffect(() => {
        const root = container.current;
        if (!views || !root) return;
        root.cacheAsTexture(true);
        return () => {
            root.cacheAsTexture(false);
        };
    }, [views]);

    if (!views) return null;
    return (
        <pixiContainer ref={container} eventMode="none">
            {views.map((v, i) => (
                <pixiSprite
                    key={i}
                    texture={v.texture}
                    x={v.x}
                    y={Math.round(v.y)}
                    filters={v.filter ? [v.filter] : undefined}
                />
            ))}
        </pixiContainer>
    );
}
