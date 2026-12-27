import type { ReactNode } from "react";

/** The original's intro picture, the floating island under the logo, with its frame holding the page */
export function IntroFrame({ children }: { children: ReactNode }) {
    return (
        <div className="intro">
            <div className="intro-frame">{children}</div>
        </div>
    );
}
