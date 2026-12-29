import { touchSession } from "@/server/auth";
import { forUser } from "@/server/http";

/** The app reports real touches and key presses here, so background refreshes never postpone auto-lock. */
export const POST = () => forUser((_userId, session) => touchSession(session));
