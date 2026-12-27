import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** A question the player answers with Yes or No */
export interface ConfirmRequest {
    title: string;
    text: string;
    onYes: () => void;
    onNo?: () => void;
    /** The buttons' labels: Yes and No unless given */
    yesLabel?: string;
    noLabel?: string;
}

/** Opens a question; its answer calls `onYes` or `onNo` */
export type AskConfirm = (request: ConfirmRequest) => void;

/** Width of the box and of a button, and the box's line, in pixels (mcMsgBox, mcMsgBut) */
const BOX_PX = 200;
const BUTTON_PX = 60;
const LINE_PX = 1;

/** @returns the left of button `index` of `count`: the original centres them at BOX_PX × (index + 1) / (count + 1) */
function buttonLeft(index: number, count: number): number {
    return (BOX_PX * (index + 1)) / (count + 1) - BUTTON_PX / 2 - LINE_PX;
}

/**
 * A question over the game, with an orange title bar and Yes / No buttons
 * (archive/client/jeu/src/Inter.hx msgBox)
 */
export function MessageBox({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
    const { t } = useTranslation("client");
    return (
        <div className="msg-box-layer">
            <div className="msg-box" role="alertdialog" aria-labelledby="msg-box-title" aria-describedby="msg-box-text">
                <h2 id="msg-box-title">{request.title}</h2>
                <p id="msg-box-text">{request.text}</p>
                <div className="msg-box-buttons">
                    <button
                        style={{ left: buttonLeft(0, 2) }}
                        onClick={() => {
                            onClose();
                            request.onYes();
                        }}
                    >
                        {request.yesLabel ?? t("common.yes")}
                    </button>
                    <button
                        style={{ left: buttonLeft(1, 2) }}
                        onClick={() => {
                            onClose();
                            request.onNo?.();
                        }}
                    >
                        {request.noLabel ?? t("common.no")}
                    </button>
                </div>
            </div>
        </div>
    );
}

/** @returns `ask`, which opens a question, and the box to render: null while no question is open */
export function useConfirm(): { ask: AskConfirm; box: ReactNode } {
    const [request, setRequest] = useState<ConfirmRequest | null>(null);
    const ask = useCallback<AskConfirm>((next) => {
        setRequest(next);
    }, []);
    const box = request && (
        <MessageBox
            request={request}
            onClose={() => {
                setRequest(null);
            }}
        />
    );
    return { ask, box };
}
