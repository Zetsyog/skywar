import type { ReactNode } from "react";

/** A panel of the content, under its riveted title bar (the original's home boxes) */
export function Box({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="box">
            <h2 className="box-title">{title}</h2>
            <div className="box-body">{children}</div>
            <div className="box-foot" />
        </section>
    );
}
