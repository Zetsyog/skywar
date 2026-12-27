import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import { PageQuerySchema, PlayerSearchSchema, type PlayerSummaryInfo, type ProfileInfo } from "@skywar/common";
import type { PlayerSummary, Profile } from "../../db/playerStore.ts";
import { HttpError, pathId, sendOk, sendPage } from "../../network.ts";
import { type AuthContext, requireAccount, sessionMiddleware } from "../auth/sessions.ts";

function summaryResource(player: PlayerSummary): PlayerSummaryInfo {
    return {
        type: "players",
        id: player.id.toString(),
        attributes: { displayName: player.displayName, memberSince: player.memberSince.toISOString() },
    };
}

function profileResource(profile: Profile): ProfileInfo {
    return {
        type: "players",
        id: profile.id.toString(),
        attributes: {
            displayName: profile.displayName,
            memberSince: profile.memberSince.toISOString(),
            games: profile.games,
        },
    };
}

/** The `/players` routes: the search by name and the profiles, for the players logged in */
export function createPlayersRouter(ctx: AuthContext): Router {
    const router = Router();
    router.use(sessionMiddleware(ctx), requireAccount);

    // ?q= the start of a name, ?page=
    router.get("/", async (req, res) => {
        const q = PlayerSearchSchema.safeParse(req.query.q);
        if (!q.success) {
            throw new HttpError(StatusCodes.BAD_REQUEST, "Invalid search", "Give 2 to 20 characters of a name in q");
        }
        const found = await ctx.players.search(q.data, PageQuerySchema.parse(req.query.page));
        sendPage(res, found.rows.map(summaryResource), found.meta);
    });

    router.get("/:id", async (req, res) => {
        const profile = await ctx.players.profile(pathId(req.params.id, "Player"));
        if (!profile) throw new HttpError(StatusCodes.NOT_FOUND, "Player not found", "No player has this id");
        sendOk(res, profileResource(profile));
    });

    return router;
}
