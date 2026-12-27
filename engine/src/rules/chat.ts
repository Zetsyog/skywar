import type { ChatMessage } from "@skywar/common";
import { getPlayer } from "../game.ts";
import type { Game } from "../state.ts";
import { GameRuleError } from "./errors.ts";

/**
 * @returns the bit of a player in a chat channel
 */
export function channelBit(playerId: number): number {
    return 1 << playerId;
}

/**
 * A player writes in the chat (`ChatWrite(msg, canal)`). The channel keeps only the bits of the game's
 * players, and always holds the sender, who reads their own messages.
 * @param nowMs when it was sent
 * @returns the message
 * @throws GameRuleError if the text is empty once trimmed
 */
export function writeChat(game: Game, playerId: number, text: string, channel: number, nowMs: number): ChatMessage {
    const player = getPlayer(game, playerId);
    if (!player) throw new GameRuleError("Unknown player");
    const trimmed = text.trim();
    if (trimmed.length === 0) throw new GameRuleError("The message is empty");
    const everyone = game.players.reduce((bits, p) => bits | channelBit(p.id), 0);
    const message: ChatMessage = {
        id: game.nextChatId++,
        from: player.id,
        channel: (channel & everyone) | channelBit(player.id),
        text: trimmed,
        time: nowMs,
    };
    game.outbox.chat.push(message);
    return message;
}
