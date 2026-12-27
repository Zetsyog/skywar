/** The accounts ADMIN_ACCOUNTS makes admins: by an identity they log in with, or by their email */
export interface AdminAccounts {
    /** `provider:subject`, as the identities' key */
    identities: string[];
    /** Lower case */
    emails: string[];
}

/**
 * @returns the admins of a comma-separated list: an entry with `@` is an email, any other `provider:subject`
 * @throws Error naming an entry that is neither
 */
export function parseAdminAccounts(raw: string | undefined): AdminAccounts {
    const admins: AdminAccounts = { identities: [], emails: [] };
    for (const entry of (raw ?? "").split(",").map((e) => e.trim())) {
        if (entry === "") continue;
        if (/^[^\s@:]+@[^\s@]+$/.test(entry)) admins.emails.push(entry.toLowerCase());
        else if (/^[a-z0-9_-]+:\S+$/i.test(entry)) admins.identities.push(entry);
        else {
            throw new Error(
                `ADMIN_ACCOUNTS lists "${entry}", which is neither an email nor provider:subject (e.g. github:123456)`,
            );
        }
    }
    return admins;
}
