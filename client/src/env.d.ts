/** Vite environment variables read by the client (set them in client/.env.local) */
interface ImportMetaEnv {
    /** Base URL of the game API, default /api/game/0 */
    readonly VITE_API_URL?: string;
    /** "1" draws the tile outlines on the island view */
    readonly VITE_DEBUG_ISLAND?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
