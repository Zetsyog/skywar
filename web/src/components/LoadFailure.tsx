import { ApiError } from "@skywar/common";
import { NotFoundPage } from "../pages/NotFoundPage.tsx";
import { Unreachable } from "./Unreachable.tsx";

/** What a page shows when the server refused what it asked: not found, or no answer */
export function LoadFailure({ error }: { error: unknown }) {
    if (error instanceof ApiError && error.status === 404) return <NotFoundPage />;
    return <Unreachable />;
}
