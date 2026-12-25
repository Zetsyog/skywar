/** How far the view moves towards the point it follows, each frame of the original (40 fps), at most 100 px */
const FOLLOW_RATE = 0.3;
const FOLLOW_MAX_STEP = 100;
const FOLLOW_FRAME_MS = 1000 / 40;

/**
 * @returns the centre of the view, moved towards `target` for `elapsedMs`, as the original's map followed a fleet
 * (archive/client/jeu/src/inter/Map.hx scrollMap, Stare). The target is clamped so that the view stays on the world.
 */
export function followStep(
    center: { x: number; y: number },
    target: { x: number; y: number },
    view: { width: number; height: number; worldWidth: number; worldHeight: number },
    elapsedMs: number,
): { x: number; y: number } {
    const axis = (from: number, to: number, screen: number, world: number) => {
        const goal = world <= screen ? world / 2 : Math.min(Math.max(to, screen / 2), world - screen / 2);
        const d = goal - from;
        if (Math.abs(d) < 1) return goal;
        const rate = Math.min(1, (FOLLOW_RATE * elapsedMs) / FOLLOW_FRAME_MS);
        return from + Math.min(Math.max(d, -FOLLOW_MAX_STEP), FOLLOW_MAX_STEP) * rate;
    };
    return {
        x: axis(center.x, target.x, view.width, view.worldWidth),
        y: axis(center.y, target.y, view.height, view.worldHeight),
    };
}
