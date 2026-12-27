import i18next from "i18next";
import { useState } from "react";
import { ApiError } from "@skywar/common";

/** @returns the server's reason for refusing an admin action (its conflicts are not all names taken), or that it is out of reach */
function refusal(e: unknown): string {
    return e instanceof ApiError ? e.message : i18next.t("web:common.unreachable");
}

/** What the last admin action said: done, or why it failed */
export interface ActionMessage {
    error: boolean;
    text: string;
}

/**
 * @returns a runner of the admin actions of a panel: one at a time, each confirmed first when it says so, then what
 * it said, and a reload of the panel once it went through
 */
export function useAdminAction(onDone: () => void) {
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<ActionMessage | null>(null);

    /** @param confirm what the action does, asked of the admin before it runs */
    async function run(action: () => Promise<unknown>, confirm?: string): Promise<boolean> {
        if (confirm !== undefined && !window.confirm(i18next.t("web:admin.confirm", { action: confirm }))) return false;
        setBusy(true);
        setMessage(null);
        try {
            await action();
            setMessage({ error: false, text: i18next.t("web:admin.done") });
            onDone();
            return true;
        } catch (e) {
            setMessage({ error: true, text: refusal(e) });
            return false;
        } finally {
            setBusy(false);
        }
    }

    return { busy, message, run };
}
