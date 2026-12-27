import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, type AccountInfo } from "@skywar/common";
import { AccountContext, type AccountState } from "../account.ts";
import { api } from "../api.ts";

/** Asks the server who is logged in, and shares the answer with the pages (useAccount); again on refresh */
export function AccountProvider({ children }: { children: ReactNode }) {
    const [account, setAccount] = useState<AccountInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [unreachable, setUnreachable] = useState(false);

    // Once the server answered, a refresh that fails keeps what it said: the page stays
    const answered = useRef(false);

    const refresh = useCallback(() => {
        api.me().then(
            (me) => {
                answered.current = true;
                setAccount(me);
                setUnreachable(false);
                setLoading(false);
            },
            (e: unknown) => {
                // 401: nobody is logged in; anything else: the server could not answer
                if (e instanceof ApiError && e.status === 401) {
                    answered.current = true;
                    setAccount(null);
                    setUnreachable(false);
                } else if (!answered.current) {
                    setUnreachable(true);
                }
                setLoading(false);
            },
        );
    }, []);

    useEffect(refresh, [refresh]);

    const state = useMemo<AccountState>(
        () => ({ account, loading, unreachable, setAccount, refresh }),
        [account, loading, unreachable, refresh],
    );
    return <AccountContext value={state}>{children}</AccountContext>;
}
