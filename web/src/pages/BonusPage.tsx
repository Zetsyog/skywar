import { useTranslation } from "react-i18next";
import { PageTitle } from "../components/PageTitle.tsx";

/** The sizes of the original's wallpaper (`gfx/backgrounds/skywar_<width>x<height>.jpg`) */
const WALLPAPERS = ["1024x768", "1280x800", "1280x1024", "1440x900", "1680x1050"] as const;

/** `/bonus`: the wallpaper, in a size for each screen */
export function BonusPage() {
    const { t } = useTranslation("web");
    return (
        <>
            <PageTitle>{t("bonus.title")}</PageTitle>
            <p className="center">{t("bonus.text")}</p>
            <figure className="wallpaper">
                <img src="/assets/backgrounds/preview.jpg" alt={t("bonus.preview")} />
                <figcaption>
                    <ul className="wallpaper-sizes">
                        {WALLPAPERS.map((size) => (
                            <li key={size}>
                                <a href={`/assets/backgrounds/skywar_${size}.jpg`} download>
                                    {size.replace("x", " × ")}
                                </a>
                            </li>
                        ))}
                    </ul>
                </figcaption>
            </figure>
        </>
    );
}
