/**
 * Give the admin role to an account of the database at DATABASE_URL, or take it away: `npm run admin -- grant Ada`.
 * It needs only the database, so it runs the same next to any server (Docker, Nix, a managed platform).
 */
import { connectPostgres } from "../src/db/db.ts";
import { migrate } from "../src/db/migrations.ts";
import { runAdminCommand } from "../src/platform/admin/adminCommand.ts";

const url = process.env.DATABASE_URL;
if (!url) {
    process.stderr.write("Set DATABASE_URL (see server/.env.example)\n");
    process.exit(1);
}
const db = connectPostgres(url);
try {
    await migrate(db);
    const { ok, output } = await runAdminCommand(db, process.argv.slice(2));
    (ok ? process.stdout : process.stderr).write(output);
    process.exitCode = ok ? 0 : 1;
} finally {
    await db.close();
}
