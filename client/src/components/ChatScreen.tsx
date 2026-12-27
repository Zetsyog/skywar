import { useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@skywar/common";
import { MAX_CHAT_LENGTH, PlayerStatus, Race, type ChatMessage, type PlayerInfo } from "@skywar/common";
import { inChannel, loadChannel, markChatRead, saveChannel, toggleChannel } from "../chat.ts";
import { cssColor, playerColor } from "../colors.ts";
import { useGame } from "../gameContext.ts";
import { useHint } from "../hint.ts";
import { usePolling } from "../hooks/usePolling.ts";
import { remote } from "../remote.ts";

/** Colour of the time of a message, per race (Chat.hx display) */
const TIME_COLORS: Readonly<Record<Race, string>> = { [Race.RACE0]: "#C07700", [Race.RACE1]: "#00CCDD" };

/** Width of a frame of the frag strip (mcAvatarInterface frag), in pixels */
const FRAG_PX = 21;

/** The strip has 27 frames: none to 26 skulls */
const MAX_FRAGS_SHOWN = 26;

/** @returns the colour with 50 added to each channel, as Chat.hx grey does to a player who left */
function lighten(color: number): number {
    const channel = (shift: number) => Math.min(255, ((color >> shift) & 0xff) + 50) << shift;
    return channel(16) | channel(8) | channel(0);
}

/** A scroll this close to the bottom counts as at the bottom, in pixels */
const BOTTOM_SLACK = 8;

/** @returns "HH:MM", in local time */
function clockTime(timeMs: number): string {
    const date = new Date(timeMs);
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** The frame of a player, with the speech bubble that adds them to the channel or removes them (Chat.hx initAvatars) */
function PlayerFrame({
    player,
    isSelf,
    talking,
    onToggle,
}: {
    player: PlayerInfo;
    isSelf: boolean;
    talking: boolean;
    onToggle: (solo: boolean) => void;
}) {
    const { t } = useTranslation("client");
    const hint = useHint(
        isSelf ? null : t(talking ? "chat.stopWritingHint" : "chat.writeToHint", { name: player.name }),
    );
    const gone = player.status !== PlayerStatus.ALIVE;
    const side = player.id % 2 === 0 ? "left" : "right";
    return (
        <div
            className={`chat-player ${side}${gone ? " gone" : ""}`}
            style={{ top: 18 + Math.floor(player.id / 2) * 106 }}
        >
            <div className="chat-frame" />
            <div
                className="chat-frags"
                role="img"
                aria-label={t("chat.frags", { count: player.frags })}
                style={{ backgroundPositionX: -FRAG_PX * Math.min(player.frags, MAX_FRAGS_SHOWN) }}
            />
            <button
                className={"chat-talk" + (talking ? " on" : "")}
                aria-label={t("chat.writeTo", { name: player.name })}
                aria-pressed={talking}
                disabled={isSelf}
                {...hint}
                onClick={(e) => {
                    onToggle(e.ctrlKey || e.metaKey);
                }}
            />
            <span
                className="chat-name"
                style={{ color: cssColor(gone ? lighten(playerColor(player.id)) : playerColor(player.id)) }}
            >
                {player.name}
            </span>
        </div>
    );
}

/** A line of the log: time, who reads it, sender, text (Chat.hx display and getFrites) */
function MessageLine({ message, players }: { message: ChatMessage; players: readonly PlayerInfo[] }) {
    const { t } = useTranslation("client");
    const { settings, gameInfo } = useGame();
    const sender = players.find((p) => p.id === message.from);
    const me = players.find((p) => p.id === gameInfo.attributes.playerId);
    const readers = players.filter((p) => p.id !== message.from && inChannel(message.channel, p.id));
    return (
        <li style={{ color: cssColor(playerColor(message.from)) }}>
            {settings.chatTime && (
                <span className="chat-time" style={{ color: TIME_COLORS[me?.race ?? Race.RACE0] }}>
                    [{clockTime(message.time)}]{" "}
                </span>
            )}
            {settings.chatChannel && (
                <span
                    className="chat-readers"
                    aria-label={t("chat.readers", { names: readers.map((p) => p.name).join(t("common.separator")) })}
                >
                    {readers.map((p) => (
                        <b key={p.id} style={{ color: cssColor(playerColor(p.id)) }}>
                            |
                        </b>
                    ))}
                </span>
            )}
            {settings.chatName && <b className="chat-sender"> {sender?.name ?? t("common.unknownPlayer")}&gt; </b>}
            <span className="chat-text">{message.text}</span>
        </li>
    );
}

/**
 * The diplomacy screen (archive/client/jeu/src/inter/mod/Chat.hx): the players on both sides, the messages
 * in the middle, and the field to write in under them. A player's speech bubble adds them to the readers
 * of the next messages, or removes them.
 */
export function ChatScreen() {
    const { gameInfo, notify, revision, pollIntervalMs } = useGame();
    const { t } = useTranslation("client");
    const gameId = gameInfo.id;
    const { players, playerId } = gameInfo.attributes;
    const selfId = playerId ?? 0;
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [channel, setChannel] = useState(() => loadChannel(gameId));
    const [text, setText] = useState("");
    const lastId = useRef(-1);
    const log = useRef<HTMLOListElement>(null);
    const atBottom = useRef(true);

    const refreshChat = usePolling(
        async (signal) => {
            const fresh = await remote.getChat(lastId.current >= 0 ? lastId.current : undefined, signal);
            const last = fresh.at(-1);
            if (!last) return;
            lastId.current = last.id;
            setMessages((current) => [...current, ...fresh.filter((m) => !current.some((c) => c.id === m.id))]);
        },
        pollIntervalMs,
        [revision],
    );

    const newest = messages.at(-1)?.id;
    useEffect(() => {
        if (newest !== undefined) markChatRead(gameId, newest);
    }, [gameId, newest]);

    // Follow new messages, unless the player has scrolled up to read older ones
    useLayoutEffect(() => {
        const element = log.current;
        if (element && atBottom.current) element.scrollTop = element.scrollHeight;
    }, [newest]);

    const changeChannel = (next: number) => {
        setChannel(next);
        saveChannel(gameId, next);
    };

    const send = (e: SyntheticEvent) => {
        e.preventDefault();
        const trimmed = text.trim();
        if (!trimmed) return;
        setText("");
        atBottom.current = true;
        remote
            .writeChat({ text: trimmed, channel })
            .catch((err: unknown) => {
                notify(err instanceof ApiError ? err.message : t("error.unreachable"));
            })
            .finally(refreshChat);
    };

    const others = players.map((p) => p.id).filter((id) => id !== selfId);

    return (
        <div className="screen" id="chat-screen">
            {players.map((player) => (
                <PlayerFrame
                    key={player.id}
                    player={player}
                    isSelf={player.id === selfId}
                    talking={player.id === selfId || inChannel(channel, player.id)}
                    onToggle={(solo) => {
                        changeChannel(toggleChannel(channel, player.id, others, selfId, solo));
                    }}
                />
            ))}
            <ol
                className="chat-log"
                ref={log}
                aria-label={t("chat.messages")}
                onScroll={(e) => {
                    const element = e.currentTarget;
                    atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_SLACK;
                }}
            >
                {messages.map((message) => (
                    <MessageLine key={message.id} message={message} players={players} />
                ))}
            </ol>
            <form className="chat-input" onSubmit={send}>
                <input
                    type="text"
                    aria-label={t("chat.message")}
                    placeholder={t("chat.placeholder")}
                    maxLength={MAX_CHAT_LENGTH}
                    value={text}
                    onChange={(e) => {
                        setText(e.target.value);
                    }}
                />
            </form>
        </div>
    );
}
