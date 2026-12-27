import { useEffect, useState } from "react";
import type { LoginOptionsInfo } from "@skywar/common";
import { api } from "./api.ts";

/** How one may log in on this instance, as the server says: the providers, the dev login */
export interface LoginOptionsState {
    /** null until the server answers */
    options: LoginOptionsInfo["attributes"] | null;
    /** The server could not be asked */
    failed: boolean;
}

/** @returns the instance's ways to log in, asked once when the page opens */
export function useLoginOptions(): LoginOptionsState {
    const [state, setState] = useState<LoginOptionsState>({ options: null, failed: false });
    useEffect(() => {
        api.loginOptions().then(
            (info) => {
                setState({ options: info.attributes, failed: false });
            },
            () => {
                setState({ options: null, failed: true });
            },
        );
    }, []);
    return state;
}
