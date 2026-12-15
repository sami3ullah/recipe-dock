import { eq } from "drizzle-orm";
import { db, type Database } from "../db/db.js";
import { sessionsTable, usersTable } from "../db/schema.js";

type Session = Pick<typeof sessionsTable.$inferInsert, "id" | "userId" | "expiresAt">;

export async function addSession(session: Session, database: Database = db): Promise<void> {
  await database.insert(sessionsTable).values(session);
}

export async function findSessionById(
  sessionId: string,
  database: Database = db,
): Promise<Session | null> {
  const [session] = await database
    .select({
      id: sessionsTable.id,
      userId: sessionsTable.userId,
      expiresAt: sessionsTable.expiresAt,
    })
    .from(sessionsTable)
    .innerJoin(usersTable, eq(sessionsTable.userId, usersTable.id))
    .where(eq(sessionsTable.id, sessionId))
    .limit(1);

  return session ?? null;
}

export async function deleteSession(sessionId: string, database: Database = db) {
  await database.delete(sessionsTable).where(eq(sessionsTable.id, sessionId));
}
