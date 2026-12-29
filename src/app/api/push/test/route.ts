import { forUser } from "@/server/http";
import { sendTest } from "@/server/push";

export const POST = () => forUser(sendTest);
