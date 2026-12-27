import type { ReactNode } from "react";

/**
 * The original's panel of a message, under its crashed bomb: red for an error (`error_top.png`, stretched down to fit
 * the text), green for a confirmation (`confirm.png`, a fixed height)
 */
export function Panel({
    kind = "error",
    title,
    children,
}: {
    kind?: "error" | "confirm";
    title: string;
    children: ReactNode;
}) {
    return (
        <section className={`panel panel-${kind}`} role={kind === "error" ? "alert" : "status"}>
            <h2 className="panel-title">{title}</h2>
            <div className="panel-body">{children}</div>
            {kind === "error" && <div className="panel-foot" />}
        </section>
    );
}
