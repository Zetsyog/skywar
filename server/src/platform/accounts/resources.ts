import type { AccountInfo, IdentityInfo, SessionInfo } from "@skywar/common";
import type { Account, Identity } from "../../db/accountStore.ts";
import type { Session } from "../../db/sessionStore.ts";

/** The JSON:API documents of the account routes */

export function accountResource(account: Account): AccountInfo {
    return {
        type: "accounts",
        id: account.id.toString(),
        attributes: {
            displayName: account.displayName,
            email: account.email,
            createdAt: account.createdAt.toISOString(),
        },
    };
}

export function identityResource(identity: Identity): IdentityInfo {
    return {
        type: "identities",
        id: `${identity.provider}:${identity.subject}`,
        attributes: {
            provider: identity.provider,
            subject: identity.subject,
            name: identity.name,
            email: identity.email,
            createdAt: identity.createdAt.toISOString(),
        },
    };
}

export function sessionResource(session: Session, currentId: number): SessionInfo {
    return {
        type: "sessions",
        id: session.id.toString(),
        attributes: {
            createdAt: session.createdAt.toISOString(),
            lastSeenAt: session.lastSeenAt.toISOString(),
            expiresAt: session.expiresAt.toISOString(),
            userAgent: session.userAgent,
            current: session.id === currentId,
        },
    };
}
