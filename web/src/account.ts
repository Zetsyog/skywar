import { createContext, startTransition, useContext } from "react";
import { useNavigate } from "react-router";
import type { AccountInfo } from "@skywar/common";
import { api } from "./api.ts";

/** Who is logged in, as the whole site sees it */
export interface AccountState {
    /** null when nobody is logged in */
    account: AccountInfo | null;
    /** The first answer has not come yet */
    loading: boolean;
    /** The server could not be asked */
    unreachable: boolean;
    /** Take the account a login or a rename answered with, or null after a logout */
    setAccount: (account: AccountInfo | null) => void;
    /** Ask the server again, for what the header shows (unread mail, the current game) */
    refresh: () => void;
}

export const AccountContext = createContext<AccountState | null>(null);

/** @returns who is logged in (inside AccountProvider) */
export function useAccount(): AccountState {
    const state = useContext(AccountContext);
    if (!state) throw new Error("useAccount() must be used inside <AccountProvider>");
    return state;
}

/** @returns what logs out: the session ends on the server, then the home page shows the landing */
export function useLogout(): () => Promise<void> {
    const { setAccount } = useAccount();
    const navigate = useNavigate();
    return async () => {
        // Even if the server cannot be told, this browser forgets the account
        await api.logout().catch(() => undefined);
        // Leave first: a page behind RequireAccount would send to the login once the account is gone. The router
        // navigates in a transition, so forgetting the account must be one too, to come after it
        await navigate("/");
        startTransition(() => {
            setAccount(null);
        });
    };
}
