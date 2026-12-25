import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useConfirm, type ConfirmRequest } from "../src/components/MessageBox.tsx";

function Asker({ request }: { request: ConfirmRequest }) {
    const { ask, box } = useConfirm();
    return (
        <>
            <button
                onClick={() => {
                    ask(request);
                }}
            >
                Ask
            </button>
            {box}
        </>
    );
}

describe("MessageBox", () => {
    it("shows the question, and Yes answers it then closes", async () => {
        const onYes = vi.fn();
        const onNo = vi.fn();
        render(<Asker request={{ title: "Cancel the move", text: "Are you sure?", onYes, onNo }} />);
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Ask" }));
        const dialog = screen.getByRole("alertdialog", { name: "Cancel the move" });
        expect(dialog).toHaveTextContent("Are you sure?");
        await userEvent.click(screen.getByRole("button", { name: "Yes" }));
        expect(onYes).toHaveBeenCalledTimes(1);
        expect(onNo).not.toHaveBeenCalled();
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("closes on No without answering yes", async () => {
        const onYes = vi.fn();
        const onNo = vi.fn();
        render(<Asker request={{ title: "Landing", text: "Land?", onYes, onNo }} />);
        await userEvent.click(screen.getByRole("button", { name: "Ask" }));
        await userEvent.click(screen.getByRole("button", { name: "No" }));
        expect(onYes).not.toHaveBeenCalled();
        expect(onNo).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
});
