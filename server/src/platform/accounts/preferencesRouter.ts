import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import {
    ClientSettingsSchema,
    ImportPreferencesRequestSchema,
    MAX_RESEARCH_PROFILES,
    type PreferencesInfo,
    Race,
    ResearchProfileNameSchema,
    SaveResearchProfileRequestSchema,
    withDefaultSettings,
} from "@skywar/common";
import type { Preferences } from "../../db/preferenceStore.ts";
import { HttpError, parseBody, sendEmptyOk, sendOk } from "../../network.ts";
import { type AuthContext, requireSession } from "../auth/sessions.ts";

function preferencesResource(preferences: Preferences | null): PreferencesInfo {
    return {
        type: "preferences",
        id: "preferences",
        meta: { imported: preferences !== null },
        attributes: {
            settings: withDefaultSettings(preferences?.settings ?? {}),
            researchProfiles: preferences?.researchProfiles ?? {},
        },
    };
}

const RaceSchema = z.enum(Race);

/**
 * @returns the race and the profile name of a path
 * @throws HttpError 404 for a race that is not one, 400 for a name a profile cannot have
 */
function profilePath(params: Record<string, string | undefined>): { race: Race; name: string } {
    const race = RaceSchema.safeParse(params.race);
    if (!race.success) throw new HttpError(StatusCodes.NOT_FOUND, "Race not found", "No race has this id");
    const name = ResearchProfileNameSchema.safeParse(params.name);
    if (!name.success) {
        throw new HttpError(StatusCodes.BAD_REQUEST, "Invalid profile name", "A profile name has 1 to 20 characters");
    }
    return { race: race.data, name: name.data };
}

/**
 * The `/me/preferences` routes: the game client's settings and research profiles, kept in the account. Mounted
 * by the `/me` router, behind its session.
 */
export function createPreferencesRouter(ctx: AuthContext): Router {
    const router = Router();

    router.get("/", async (_req, res) => {
        const { account } = requireSession(res);
        sendOk(res, preferencesResource(await ctx.preferences.get(account.id)));
    });

    // what the browser kept before the account did: stored only by an account that stores nothing yet
    router.post("/import", async (req, res) => {
        const { account } = requireSession(res);
        const body = parseBody(ImportPreferencesRequestSchema, req.body);
        sendOk(res, preferencesResource(await ctx.preferences.importOnce(account.id, body)));
    });

    router.put("/settings", async (req, res) => {
        const { account } = requireSession(res);
        const settings = parseBody(ClientSettingsSchema, req.body);
        await ctx.preferences.setSettings(account.id, settings);
        sendEmptyOk(res);
    });

    // save a profile, in place of the one of that name if there is one
    router.put("/research-profiles/:race/:name", async (req, res) => {
        const { account } = requireSession(res);
        const { race, name } = profilePath(req.params);
        const { technologies } = parseBody(SaveResearchProfileRequestSchema, req.body);
        if (!(await ctx.preferences.saveProfile(account.id, race, name, technologies))) {
            throw new HttpError(
                StatusCodes.CONFLICT,
                "Too many profiles",
                `A race has at most ${MAX_RESEARCH_PROFILES.toString()} profiles: delete one first`,
            );
        }
        sendEmptyOk(res);
    });

    router.delete("/research-profiles/:race/:name", async (req, res) => {
        const { account } = requireSession(res);
        const { race, name } = profilePath(req.params);
        if (!(await ctx.preferences.deleteProfile(account.id, race, name))) {
            throw new HttpError(StatusCodes.NOT_FOUND, "Profile not found", "The race has no profile of this name");
        }
        sendEmptyOk(res);
    });

    return router;
}
