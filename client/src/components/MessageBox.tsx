import { useCallback, useState, type ReactNode } from "react";

/** A question the player answers with Yes or No */
export interface ConfirmRequest {
    title: string;
    text: string;
    onYes: () => void;
    onNo?: () => void;
}

/** Opens a question; its answer calls `onYes` or `onNo` */
export type AskConfirm = (request: ConfirmRequest) => void;

/**
 * A question over the game, with an orange title bar and Yes / No buttons
 * (archive/client/jeu/src/Inter.hx msgBox)
 */
export function MessageBox({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
    return (
        <div className="msg-box-layer">
            <div className="msg-box" role="alertdialog" aria-labelledby="msg-box-title" aria-describedby="msg-box-text">
                <h2 id="msg-box-title">{request.title}</h2>
                <p id="msg-box-text">{request.text}</p>
                <div className="msg-box-buttons">
                    <button
                        onClick={() => {
                            onClose();
                            request.onYes();
                        }}
                    >
                        Yes
                    </button>
                    <button
                        onClick={() => {
                            onClose();
                            request.onNo?.();
                        }}
                    >
                        No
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
