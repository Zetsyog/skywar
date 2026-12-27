import type { ReactNode } from "react";

/**
 * A panel of the content, under its riveted title bar (the original's home boxes). The profile's variant has the
 * taller bar with the round buttons drawn on it (`perso_header_profile.png`); `actions` go over them.
 */
export function Box({
    title,
    variant,
    actions,
    children,
}: {
    title: string;
    variant?: "profile";
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className={variant ? `box box-${variant}` : "box"}>
            <div className="box-head">
                <h2 className="box-title">{title}</h2>
                {actions}
            </div>
            <div className="box-body">{children}</div>
            <div className="box-foot" />
        </section>
    );
}
