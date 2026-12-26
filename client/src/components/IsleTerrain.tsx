import { Assets, ColorMatrixFilter, Rectangle, Texture, type Container } from "pixi.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { asset } from "../assets.ts";
import { FOG_COLOR, type TerrainSprite } from "../isleTerrain.ts";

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

/** What a terrain piece is drawn with */
export interface TerrainLook {
    texture: Texture;
    filter: ColorMatrixFilter | undefined;
}

/** Plain grass, put under the buildings (isleTerrain.ts clearUnderBuildings) */
const PLAIN_GRASS = "island/ground/grass_0.png";

/**
 * @returns a function giving the texture and fog filter of a terrain piece, once the island's ground is loaded;
 * null until then
 */
export function useTerrainLooks(sprites: readonly TerrainSprite[]): ((sprite: TerrainSprite) => TerrainLook) | null {
    const urls = useMemo(() => [...new Set([PLAIN_GRASS, ...sprites.map((s) => s.path)].map(asset))], [sprites]);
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

    return useMemo(() => {
        if (!textures) return null;
        const filters = new Map<number, ColorMatrixFilter>();
        const cropped = new Map<string, Texture>();
        return (s: TerrainSprite): TerrainLook => {
            const key = `${s.path}@${String(s.cropTop)}`;
            let texture = cropped.get(key);
            if (!texture) {
                texture = croppedTexture(textures[asset(s.path)] ?? Texture.EMPTY, s.cropTop);
                cropped.set(key, texture);
            }
            let filter: ColorMatrixFilter | undefined;
            if (s.fog > 0) {
                filter = filters.get(s.fog) ?? fogFilter(s.fog);
                filters.set(s.fog, filter);
            }
            return { texture, filter };
        };
    }, [textures]);
}

/**
 * Terrain pieces drawn one after the other between two buildings (isleDepth.ts). They do not change while the
 * buildings stay, so they are drawn once, filters included, and kept as a texture.
 */
export function TerrainRun({
    sprites,
    look,
}: {
    sprites: readonly TerrainSprite[];
    look: (sprite: TerrainSprite) => TerrainLook;
}) {
    const container = useRef<Container>(null);
    useEffect(() => {
        const root = container.current;
        if (!root) return;
        root.cacheAsTexture(true);
        return () => {
            root.cacheAsTexture(false);
        };
    }, [sprites, look]);

    return (
        <pixiContainer ref={container} eventMode="none">
            {sprites.map((s, i) => {
                const { texture, filter } = look(s);
                return (
                    <pixiSprite
                        key={i}
                        texture={texture}
                        x={s.x}
                        y={Math.round(s.y)}
                        filters={filter ? [filter] : undefined}
                    />
                );
            })}
        </pixiContainer>
    );
}
