import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, type AccountInfo } from "@skywar/common";
import { AccountContext, type AccountState } from "../account.ts";
import { api } from "../api.ts";

/** Asks the server who is logged in, once, and shares the answer with the pages (useAccount) */
export function AccountProvider({ children }: { children: ReactNode }) {
    const [account, setAccount] = useState<AccountInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [unreachable, setUnreachable] = useState(false);

    useEffect(() => {
        api.me().then(
            (me) => {
                setAccount(me);
                setLoading(false);
            },
            (e: unknown) => {
                // 401: nobody is logged in; anything else: the server could not answer
                setUnreachable(!(e instanceof ApiError && e.status === 401));
                setLoading(false);
            },
        );
    }, []);

    const state = useMemo<AccountState>(
        () => ({ account, loading, unreachable, setAccount }),
        [account, loading, unreachable],
    );
    return <AccountContext value={state}>{children}</AccountContext>;
}
