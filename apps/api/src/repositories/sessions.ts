import { eq } from "drizzle-orm";
import { db } from "../db/db.js";
import { sessionsTable, usersTable } from "../db/schema.js";

type Session = Pick<
  typeof sessionsTable.$inferInsert,
  "id" | "userId" | "expiresAt"
>;

export async function addSession(session: Session): Promise<void> {
  await db.insert(sessionsTable).values(session);
}

export async function findSessionById(
  sessionId: string,
): Promise<Session | null> {
  const [session] = await db
    .select({
      id: sessionsTable.id,
      userId: sessionsTable.userId,
      expiresAt: sessionsTable.expiresAt,
    })
    .from(sessionsTable)
    // this join is a defensive check to make sure that user exist in the user table
    // not needed since we have FK constraint, but still adding it here
    .innerJoin(usersTable, eq(sessionsTable.userId, usersTable.id))
    .where(eq(sessionsTable.id, sessionId))
    .limit(1);

  return session ?? null;
}

export async function deleteSession(sessionId: string) {
  await db.delete(sessionsTable).where(eq(sessionsTable.id, sessionId));
}
