import { useTranslation } from "react-i18next";
import type { ProviderInfo } from "@skywar/common";
import { loginUrl } from "../api.ts";

/**
 * A button per OAuth provider of the instance, worded to log in or to sign up; `small` (the landing's) says only the
 * provider's name, the rest in its tooltip
 */
export function Providers({
    providers,
    returnTo,
    signup = false,
    small = false,
}: {
    providers: ProviderInfo[];
    returnTo: string;
    signup?: boolean;
    small?: boolean;
}) {
    const { t } = useTranslation("web");
    if (providers.length === 0) return null;
    return (
        <ul className={small ? "providers intro-login" : "providers"}>
            {providers.map((provider) => {
                const text = t(signup ? "signup.with" : "login.with", { provider: provider.label });
                return (
                    <li key={provider.id}>
                        <a className="button" href={loginUrl(provider.id, returnTo)} title={small ? text : undefined}>
                            {small ? provider.label : text}
                        </a>
                    </li>
                );
            })}
        </ul>
    );
}
