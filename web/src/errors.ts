import i18next from "i18next";
import { ApiError } from "@skywar/common";

/** @returns what to tell the player about a failed API call: the server's reason, or that it is out of reach */
export function errorText(e: unknown): string {
    if (!(e instanceof ApiError)) return i18next.t("web:common.unreachable");
    if (e.status === 409) return i18next.t("web:common.nameTaken");
    return e.message;
}
