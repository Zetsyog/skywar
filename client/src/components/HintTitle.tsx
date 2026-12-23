import type { ReactNode } from "react";

/** A hint made of a bold title over a smaller text (archive/com/Lang.hx getTitleDesc) */
export function HintTitle({ title, children }: { title: ReactNode; children?: ReactNode }) {
    return (
        <>
            <strong className="hint-title">{title}</strong>
            {children !== undefined && <span className="hint-desc">{children}</span>}
        </>
    );
}
