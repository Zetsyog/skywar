import type { ReactNode } from "react";

/** The title of a visitor's page, in the dark bar hung on the frame under the menu */
export function PageTitle({ children }: { children: ReactNode }) {
    return <h1 className="page-title">{children}</h1>;
}
