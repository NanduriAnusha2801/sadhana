import { pushEndpointInput, pushSubscriptionInput } from "@/lib/schemas";
import { body, forUser } from "@/server/http";
import { removeSubscription, saveSubscription } from "@/server/push";

export const POST = (request: Request) =>
  forUser(async (userId) =>
    saveSubscription(userId, await body(request, pushSubscriptionInput), request.headers.get("user-agent") ?? ""),
  );

export const DELETE = (request: Request) =>
  forUser(async (userId) => removeSubscription(userId, (await body(request, pushEndpointInput)).endpoint));
