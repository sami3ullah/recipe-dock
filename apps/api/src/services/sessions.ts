import { createHash, randomBytes } from "node:crypto";
import {
  addSession,
  deleteSession,
  findSessionById,
} from "../repositories/sessions.js";

type AuthSession = {
  userId: string;
  sessionId: string;
};

// day * 24 hours * 60 mins * 60 seconds * 1000 ms
const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function expiresAtMs() {
  const date = new Date(
    Math.floor(Date.now() / 1000) * 1000 + SESSION_LIFETIME_MS,
  );
  return date;
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");

  // s
  const expiresAt = expiresAtMs();

  await addSession({
    id: hashToken(token),
    userId: userId,
    expiresAt: expiresAt,
  });

  return { token, expiresAt };
}

export async function validateSessionToken(
  token: string,
): Promise<AuthSession | null> {
  const tokenRegex = /^[A-Za-z0-9_-]{43}$/;
  if (!tokenRegex.test(token)) return null;

  const session = await findSessionById(hashToken(token));

  // if the session is expired
  if (!session || session.expiresAt.getTime() <= Date.now()) return null;

  return {
    userId: session.userId,
    sessionId: session.id,
  };
}

export async function invalidateSession(sessionId: string): Promise<void> {
  await deleteSession(sessionId);
}
