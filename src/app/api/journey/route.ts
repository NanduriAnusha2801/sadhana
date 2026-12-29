import { journeyPatch, startJourneyInput } from "@/lib/schemas";
import { body, forUser } from "@/server/http";
import { startJourney, updateJourney } from "@/server/journeys";

/** Starts a journey. An existing one is archived, or deleted if asked. */
export const POST = (request: Request) =>
  forUser(async (userId) => startJourney(userId, await body(request, startJourneyInput)));

export const PATCH = (request: Request) =>
  forUser(async (userId) => updateJourney(userId, await body(request, journeyPatch)));
