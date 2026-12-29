// Prints fresh secrets to paste into .env or Vercel.
import { randomBytes, randomInt } from "node:crypto";
import * as webpush from "web-push";

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY="${publicKey}"`);
console.log(`VAPID_PRIVATE_KEY="${privateKey}"`);

// Unambiguous letters and digits, grouped so it is easy to type on a phone.
const letters = "abcdefghjkmnpqrstuvwxyz23456789";
const group = () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join("");
console.log(`APP_PASSCODE="${[group(), group(), group(), group()].join("-")}"`);
console.log(`CRON_SECRET="${randomBytes(32).toString("hex")}"`);
