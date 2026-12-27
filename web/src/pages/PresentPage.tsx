import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";
import { BUILDINGS, Race, SHIPS, TECHNOLOGIES } from "@skywar/common";
import { PageTitle } from "../components/PageTitle.tsx";
import { ScreenshotGrid } from "../components/ScreenshotGrid.tsx";

// TODO(race1): count the Dangren too once they are playable
const PLAYABLE = Race.RACE0;

/** The facts of the list, with the counts of the playable race from the rule tables, so they never go stale */
const FACTS: readonly {
    key: "races" | "ships" | "buildings" | "technologies" | "days" | "open" | "moustaches";
    count?: number;
}[] = [
    { key: "races" },
    { key: "ships", count: SHIPS.filter((s) => s.race === PLAYABLE).length },
    { key: "buildings", count: BUILDINGS.filter((b) => b.race === PLAYABLE).length },
    { key: "technologies", count: TECHNOLOGIES.filter((t) => t.race === PLAYABLE).length },
    { key: "days" },
    { key: "open" },
    { key: "moustaches" },
];

/** `/present`: the game told to a visitor, its figures, the screenshots, and the way to sign up */
export function PresentPage() {
    const { t } = useTranslation("web");
    const bold = { b: <strong /> };
    return (
        <>
            <PageTitle>{t("present.title")}</PageTitle>
            <p className="center">
                <Trans t={t} i18nKey="present.intro" components={bold} />
            </p>
            <p className="center">
                <Trans t={t} i18nKey="present.pitch" components={bold} />
            </p>
            <ul className="facts">
                {FACTS.map(({ key, count }) => (
                    <li key={key}>
                        <Trans t={t} i18nKey={`present.facts.${key}`} components={bold} count={count} />
                    </li>
                ))}
            </ul>
            <Link className="call" to="/signup">
                {t("present.signup")}
            </Link>
            <ScreenshotGrid />
        </>
    );
}
