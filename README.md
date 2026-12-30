# Sadhana – Sacred Daily Practice

A sloka-chanting companion: a digital rudraksha mala that counts for you, a journey of days, and gentle reminders that stop once the day's target is reached. Practise as many slokas side by side as you like, each with its own target, dates, reminders and history. A new one starts at 45 days × 1,000 repetitions with reminders every 3 hours from 7 AM to 10 PM; everything is editable.

Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Framer Motion, Prisma 7, PostgreSQL, Web Push. Requires Node 22.12 or newer.

## Run it locally

```bash
npm install
cp .env.example .env     # then paste in the output of: npm run keys
npm run db:local         # terminal 1: a self-contained PostgreSQL, data in .pgdata
npm run db:deploy        # terminal 2: create the tables (first time, and after schema changes)
npm run dev              # http://localhost:3000
```

No PostgreSQL install is needed. To use your own local server, set `DATABASE_URL` and skip `db:local`.

**Production is off limits from here.** Every Prisma command that opens a database, and `npm run dev`, stops unless the database is on this computer (`src/server/database-guard.ts`). Neon is migrated only by Vercel's production build. Keep Neon's address in Vercel, never in `.env`. After editing `.env`, open a new terminal: some editors copy its values into terminals when they open, and those win over the file.

Offline pages are only active in a production build: `npm run build && npm start`.

| Command | What it does |
| --- | --- |
| `npm test` | All tests. `test:unit` and `test:db` run each half |
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm run db:migrate` | Create a migration after editing `prisma/schema.prisma` |
| `npm run keys` | Print fresh VAPID keys, a passcode and a cron secret |
| `npm run assets` | Re-render the bead and icons |

The database tests start their own throwaway PostgreSQL. Set `TEST_DATABASE_URL` to use another **empty** one.

## Deploy to Vercel with Neon

1. Create a Neon project. Copy the **pooled** and the **direct** connection strings.
2. Push this folder to a Git repository and import it in Vercel.
3. Add environment variables before the first deploy:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | Neon pooled string |
   | `DIRECT_URL` | Neon direct string (used for migrations) |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, `APP_PASSCODE` | From `npm run keys`. Use different ones from your local `.env`. `APP_PASSCODE` is the recovery key (see Passcode); the app refuses to run on Vercel without it |
   | `VAPID_SUBJECT` | Optional. Defaults to the site's address |

   Apply them to the **Production** environment only.

4. Deploy. Production builds run the migrations; preview builds never do. Functions run in Singapore (`regions` in `vercel.json`); change it to match your database's region.
5. Set up the reminder schedule, below.
6. Open the site on your phone and enter the recovery key once. The app then asks you to create your own passcode and first sloka. Install it, and turn on reminders under **Reminders**.

Keep the VAPID keys stable: changing them invalidates existing subscriptions until each device next opens the app.

## Passcode

Create it during setup or under **Settings → Security**: a PIN of 6 or more digits, or a phrase of 8 or more characters. There you can also change it, turn it off, lock at once, or lock after a chosen time without a touch.

- **Forgotten it?** On the lock screen choose **Forgot passcode?** and enter `APP_PASSCODE` from your server's settings. You then choose a new passcode. Nothing in your practice is lost. Without that key there is no way in short of clearing the `AppSecurity` table yourself, so keep a copy in a password manager.
- Only a salted scrypt hash is stored. Sessions live on the server behind an HTTP-only cookie, last 180 days unused, and end on every other device when the passcode changes.
- After 5 wrong attempts an address waits 1 minute, then longer, up to an hour. All addresses together get 100 wrong passcodes a day; after that only the recovery key works until the day passes.
- Turning the passcode off keeps `APP_PASSCODE` guarding new devices, if it is set.
- Locking removes the readable copy of your practice from the device, so unlocking needs a connection. Taps you made offline stay and are sent afterwards. If you often chant offline, choose a longer auto-lock time.

## Several slokas

- With one sloka, Today shows its mala. With more, it lists each one with its own progress.
- **Pause** passes over the days you rest, moving the end date out. **Archive** keeps the history and stops reminders. **Restart** begins at day 1 and keeps the old journey, unless you tick delete. **Delete** erases that sloka only.
- Each reminder names its sloka and opens its mala. Slokas due at the same time send one notification each.
- A tap records which journey it was made for, so switching, syncing late or deleting another sloka can't move it. Taps waiting for a journey that no longer exists are dropped, and the app says so.

## Reminder scheduling

`/api/cron/reminders` works out what is due now and sends it. It is safe to call as often as you like: each time slot is claimed once in the database. So reminders are as punctual as whatever calls it.

**Vercel Hobby runs cron jobs at most once a day, at any point within the scheduled hour, and rejects deployments that ask for more.** `vercel.json` therefore has one daily run (01:30 UTC, between 6:30 and 7:29 AM in India). Hobby alone can't deliver reminders every 3–4 hours. Choose one:

| Option | Cost | Punctuality |
| --- | --- | --- |
| **cron-job.org** or a similar service: GET `https://your-app/api/cron/reminders` every 15 minutes with header `Authorization: Bearer <CRON_SECRET>` | Free | Within about 15 minutes. Recommended |
| **GitHub Actions**: `.github/workflows/reminders.yml` is included. Add the `APP_URL` and `CRON_SECRET` repository secrets | Free for public repos; private repos use Actions minutes | Often 5–30 minutes late, and occasionally skipped |
| **Vercel Pro**: change the schedule in `vercel.json` to `*/5 * * * *` | Paid | Within about 5 minutes |

A slot can still be sent up to 90 minutes late; after that it is skipped. While the app is open it also asks the server to check when a reminder time passes.

Calling every 5 minutes is more punctual but keeps a Neon database from sleeping, which uses up free compute hours. Every 15 minutes is a good compromise.

## How counting stays correct

- Each tap gets a unique id and is written to the device before the screen updates, then sent in small batches. The server ignores ids it has seen, so retries and reconnects can't double count.
- The server applies taps in order behind a row lock, and alone decides the target cap and completion.
- Taps are filed under the day they were made in your timezone, even if they arrive after midnight.
- Two taps within 150 ms count as one (`TAP_GUARD_MS` in `src/lib/defaults.ts`).
- A changed target applies from today. Earlier days keep the target they had. Raising it above today's count reopens a completed day.
- Dates can't be edited to exclude a day you chanted. Restarting a journey archives it unless you tick delete.
- Overall progress is repetitions done out of the journey's total. Missed days still pass; extend the journey if you want to make them up.

## Limitations

- **iPhone and iPad:** notifications need iOS 16.4+ and the app added to the Home Screen. Web apps can't vibrate the phone.
- **Offline:** open the app once while connected first. Counting, undo and switching slokas work offline; adding, editing, pausing and settings don't. Waiting taps are sent when the app is next open, not in the background. Clearing site data before then loses them.
- **After counting offline,** the server can't know the target was reached until you reconnect, so a reminder may still arrive.
- **Sound and vibration of notifications** are ultimately controlled by the device. Browsers don't allow a silent notification that vibrates.
- **Battery savers** on some Android phones delay push messages. Exempt the browser or app if reminders arrive late.
- **Accounts:** single user. For real accounts, resolve the signed-in user in `appUserId` (`src/server/auth.ts`); all data is already keyed by user.

## Layout

```
prisma/            schema and migrations
public/sw.js       service worker: offline pages and push
scripts/           local database, keys, asset renderer
src/lib/           pure rules shared by server and client (counting, dates, journey, reminders)
src/server/        database services
src/client/        offline outbox, sync, sound, push registration
src/components/    interface; mala.tsx draws the beads
src/app/           pages and API routes
tests/unit, tests/db
```

## Updating the live app

Commit and push to `main`; Vercel tests nothing itself, so run `npm test` first. It then migrates and deploys. Installed phones pick up the new version the next time they open the app online. If a release misbehaves, use Vercel's **Instant Rollback**. Local and production data are separate databases, so nothing you do locally touches your practice.
