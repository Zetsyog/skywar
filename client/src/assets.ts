import { Assets, Texture } from "pixi.js";
import { useEffect, useState } from "react";

/**
 * URL of a file in public/assets
 */
export function asset(path: string): string {
    return `${import.meta.env.BASE_URL}assets/${path}`;
}

/**
 * Load a texture through the Pixi asset cache.
 * Returns Texture.EMPTY until the image is loaded.
 */
export function useTexture(url: string): Texture {
    const [loaded, setLoaded] = useState<{ url: string; texture: Texture } | null>(null);

    useEffect(() => {
        if (Assets.cache.has(url)) return;
        let alive = true;
        Assets.load<Texture>(url)
            .then((texture) => {
                if (alive) setLoaded({ url, texture });
            })
            .catch((err: unknown) => {
                console.error("cannot load texture", url, err);
            });
        return () => {
            alive = false;
        };
    }, [url]);

    if (Assets.cache.has(url)) return Assets.get<Texture>(url);
    return loaded?.url === url ? loaded.texture : Texture.EMPTY;
}
