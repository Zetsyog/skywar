/**
 * The fonts of the original client, extracted from its SWFs (client/public/assets/font/original,
 * declared in main.css). The names differ from the system fonts so that an installed Verdana cannot
 * replace the extracted one; the system fonts are only fallbacks.
 */
export const UI_FONT = ["SW Verdana", "Verdana", "DejaVu Sans", "sans-serif"];

/** Faces that Pixi draws with: canvas text does not wait for a web font, so they load first */
const PIXI_FACES = ['10px "SW Verdana"', 'bold 10px "SW Verdana"'];
/** Past this delay the game starts anyway, with the fallback fonts */
const LOAD_TIMEOUT_MS = 3000;

/** @returns once the faces Pixi needs are loaded, or have failed to, or after LOAD_TIMEOUT_MS */
export async function loadFonts(): Promise<void> {
    if (typeof document === "undefined" || !("fonts" in document)) return;
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, LOAD_TIMEOUT_MS));
    const loads = Promise.all(PIXI_FACES.map((face) => document.fonts.load(face))).then(
        () => undefined,
        (err: unknown) => {
            console.error("cannot load the game fonts", err);
        },
    );
    await Promise.race([loads, timeout]);
}
