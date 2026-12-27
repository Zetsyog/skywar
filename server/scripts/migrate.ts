/**
 * Bring the database at DATABASE_URL up to date: `npm run db:migrate`. The server also does it on start.
 */
import { connectPostgres } from "../src/db/db.ts";
import { migrate } from "../src/db/migrations.ts";

const url = process.env.DATABASE_URL;
if (!url) {
    process.stderr.write("Set DATABASE_URL (see server/.env.example)\n");
    process.exit(1);
}
const db = connectPostgres(url);
try {
    const ran = await migrate(db);
    process.stdout.write(ran.length > 0 ? `applied: ${ran.join(", ")}\n` : "the schema is up to date\n");
} finally {
    await db.close();
}
