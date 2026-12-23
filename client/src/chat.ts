/**
 * The chat channel, kept per game in the browser, and how far the player has read
 * (archive/client/jeu/src/inter/mod/Chat.hx, Param.hx setCanal and readUntil)
 */

/** Every player of a game, whatever their ids: the server keeps only the game's players */
export const EVERYONE = 0xff;

/** @returns the bit of a player in a channel */
export function channelBit(playerId: number): number {
    return 1 << playerId;
}

/** @returns whether the channel holds the player */
export function inChannel(channel: number, playerId: number): boolean {
    return (channel & channelBit(playerId)) !== 0;
}

/**
 * @returns the channel once a player's speech bubble is clicked (Chat.hx toggleAvatar). A click adds or
 * removes the player. A ctrl-click keeps the player, and removes every other one if any is in, or adds them
 * all if none is. The player who writes is always in.
 * @param others every other player of the game, the one who writes left out
 */
export function toggleChannel(
    channel: number,
    playerId: number,
    others: readonly number[],
    selfId: number,
    solo: boolean,
): number {
    let next = channel;
    if (!solo) {
        next ^= channelBit(playerId);
    } else {
        next |= channelBit(playerId);
        const rest = others.filter((id) => id !== playerId && id !== selfId);
        const anyIn = rest.some((id) => inChannel(channel, id));
        for (const id of rest) next = anyIn ? next & ~channelBit(id) : next | channelBit(id);
    }
    return next | channelBit(selfId);
}

interface StoredChat {
    channel: number;
    lastRead: number;
}

function storageKey(gameId: string): string {
    return `skywar:chat:${gameId}`;
}

function load(gameId: string): StoredChat {
    const stored: StoredChat = { channel: EVERYONE, lastRead: -1 };
    try {
        const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey(gameId)) ?? "null");
        if (typeof parsed === "object" && parsed !== null) {
            if ("channel" in parsed && Number.isInteger(parsed.channel)) stored.channel = Number(parsed.channel);
            if ("lastRead" in parsed && Number.isInteger(parsed.lastRead)) stored.lastRead = Number(parsed.lastRead);
        }
    } catch (err) {
        console.warn("ignoring unreadable chat data", err);
    }
    return stored;
}

function save(gameId: string, change: Partial<StoredChat>) {
    window.localStorage.setItem(storageKey(gameId), JSON.stringify({ ...load(gameId), ...change }));
}

/** @returns the channel the player last wrote to in this game: everyone at first */
export function loadChannel(gameId: string): number {
    return load(gameId).channel;
}

export function saveChannel(gameId: string, channel: number) {
    save(gameId, { channel });
}

/** @returns the id of the last message the player has seen in this game, -1 for none */
export function lastReadChatId(gameId: string): number {
    return load(gameId).lastRead;
}

export function markChatRead(gameId: string, messageId: number) {
    if (messageId > lastReadChatId(gameId)) save(gameId, { lastRead: messageId });
}

/** @returns whether the game has a message the player has not seen (Chat.hx haveNewMessage) */
export function hasUnreadChat(gameId: string, lastChatId: number | null): boolean {
    return lastChatId !== null && lastChatId > lastReadChatId(gameId);
}
