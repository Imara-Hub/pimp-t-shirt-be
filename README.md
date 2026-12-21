# pimp-be

GraphQL API for the Pimp My T-shirt POS.

## Requirements

- Node.js 26 (`nvm use`), Yarn 4
- MongoDB running as a **replica set** (needed for transactions), e.g. `mongod --replSet rs0` then `rs.initiate()` once in `mongosh`

## Run

```sh
yarn install
yarn dev               # http://localhost:4000/graphql (GraphiQL outside production)
```

## Scripts

| Script           | What it does                                                   |
| ---------------- | -------------------------------------------------------------- |
| `yarn dev`       | Start with file watching (Node runs the TypeScript directly)   |
| `yarn start`     | Start without watching                                         |
| `yarn codegen`   | Regenerate `src/types/graphql.ts` from the schemas             |
| `yarn typecheck` | Strict TypeScript check                                        |
| `yarn test`      | Vitest, against an in-memory MongoDB replica set               |
| `yarn backup`    | Send the whole database to the Telegram chat (`--out <folder>` saves it instead) |
| `yarn restore <file>` | Show what a backup holds; with `--yes`, put the database back as it was |
| `yarn reset-pin <phone>` | Last resort for an Owner with no recovery code: prints a new PIN |

Run `yarn codegen` after changing any `schema.graphql`.

## Environment (`.env`)

Copy `.env.example` to `.env` at the repo root and fill it in (`.env` is gitignored, never commit it):

| Variable      | Required | Default       | Notes                                                        |
| ------------- | -------- | ------------- | ------------------------------------------------------------ |
| `NODE_ENV`    | no       | `development` | `development`, `test` or `production`                        |
| `PORT`        | no       | `4000`        |                                                              |
| `MONGODB_URI` | yes      |               | Replica set, e.g. `mongodb://localhost:27017/pmt?replicaSet=rs0` |
| `JWT_SECRET`  | yes      |               | At least 32 characters                                       |
| `COOKIE_SECURE` | no | `true` in production | Send the login cookie over https only. Set `false` only for a server reached over plain http on the shop's network |
| `TRUST_PROXY` | no | `false` | `true` behind Caddy/nginx on the same machine; `2` on Render behind Vercel. See Limits |
| `TELEGRAM_BOT_TOKEN` | no |  | With the one below: alerts and nightly backups go to Telegram. See Alerts |
| `TELEGRAM_CHAT_ID` | no |  | The chat the bot writes to |
| `CLOUDINARY_CLOUD_NAME` | no |         | With the two below, turns on "Upload design" on new print orders |
| `CLOUDINARY_API_KEY`    | no |         | Digits, from the Cloudinary dashboard                        |
| `CLOUDINARY_API_SECRET` | no |         | Stays on the server; only signatures go to the browser       |

## First Owner

While the shop has no accounts, `setupStatus` returns `needsSetup: true` and the app shows sign-up. The
`signUpOwner` mutation creates the first Owner and logs them in; it refuses once any account exists. The
Owner then adds the other staff, either way:

- **Directly** with `createUser`: a name, a role and a PIN the Owner chooses.
- **By link** with `inviteStaff`, so the person chooses their own PIN (see below).

A phone number is needed for Owners only (their recovery code goes with it); no two active accounts may share a name.

## Staff join through links

`inviteStaff` (a name and a role) makes a one-time link, `/join/<token>`, that the Owner sends, e.g. on WhatsApp;
the person opens it, chooses their PIN (a phone number is optional, except for an Owner), and is logged in
(`acceptInvite`). `pinResetLink` does the same for a staff member who forgot their PIN: they choose a new one, the
account unlocks and their other sessions end. A link works once, for 48 hours; only a hash of it is kept, `invites`
lists those still waiting and `cancelInvite` stops one. Wrong links count towards the login limit. Making and
cancelling links, joining and resetting are all in the audit log.

## Logins

- **Tap your name, type your PIN:** the public `loginNames` query lists the active accounts' names (no phone or role)
  for the login page, and `login` takes the tapped account's id and its PIN.
- **The login lives only in a cookie** (`pmt_session`): HttpOnly, so the page's scripts never see it, and
  SameSite=Strict, so other sites cannot send it. `login`, `signUpOwner`, `recoverOwnerPin` and `changeMyPin` set it; it lasts 12
  hours. An `Authorization` header is ignored.
- **`logout`** clears the cookie and ends every session of that user, on every device.
- **PINs:** 4 or 6 digits, but Owners and Managers need 6. An Owner or Manager on a 4-digit PIN (from before this
  rule, or just promoted) has `me.mustChangePin` true and the app reminds them to choose 6 digits with `changeMyPin`
  (the Settings page); nothing is blocked.

## Limits

- **Logins:** an address that gets the PIN wrong 10 times in a minute waits out the minute; right
  PINs are never counted, so staff logging in normally are never held up. On top of that, an account locks after 5 wrong PINs in a row,
  for longer each time: 15 minutes, then 1 hour, then 24 hours, until a successful login (the Owner can unlock it at
  once on the Staff page, by setting a new PIN or sending a PIN-reset link).
  The address is the connecting socket's unless `TRUST_PROXY` is set, so without it every device behind the
  Next.js app shares one address. `TRUST_PROXY=true` trusts one proxy on the same machine (Caddy, nginx);
  a number trusts that many proxies in front, each of which adds the address it saw to `X-Forwarded-For`
  (`2` for Vercel in front of Render). Set it to exactly the number of proxies: one too many and a browser can
  claim any address. The counts are kept in MongoDB, so they survive a restart and every server shares them.
- **Recovering a PIN:** wrong recovery codes count towards the same 10-a-minute limit as wrong logins.
- **Query depth:** operations nested more than 8 fields deep are refused; introspection is not counted.

## Deploying (Vercel + Render + MongoDB Atlas)

1. **Database: MongoDB Atlas.** Create a cluster (an Atlas cluster is always a replica set, which the
   transactions need) in the region closest to Render's Frankfurt, a database user, and under Network Access allow
   Render's outbound addresses (Render → service → Connect → Outbound; or `0.0.0.0/0` with a strong password). Copy
   the `mongodb+srv://…` address, with a database name, e.g. `…mongodb.net/pmt`.
2. **Telegram bot** (alerts and backups): in Telegram, talk to **@BotFather**, `/newbot`, and copy the token. Send
   your new bot any message, then open `https://api.telegram.org/bot<token>/getUpdates` and copy `chat.id`.
3. **Backend: Render.** New → Blueprint → this repo; `render.yaml` sets up the API (`pimp-be`) and the nightly
   backup (`pimp-be-backup`). Enter `MONGODB_URI`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` when asked;
   `JWT_SECRET` is generated. The API runs with `NODE_ENV=production`: GraphiQL is off and unexpected errors reach
   the app only as "Something went wrong". Note its address, e.g. `https://pimp-be.onrender.com`.
4. **Frontend: Vercel.** Import `pimp-t-shirt-fr`, and in Settings → Environment Variables set `API_URL` to the
   backend's address (read when the app is **built**: redeploy after changing it) and
   `ENABLE_EXPERIMENTAL_COREPACK=1` (so Vercel uses the Yarn version in package.json). Set Settings → Functions →
   region to Frankfurt (`fra1`), next to the backend. The browser only talks to the Vercel app, which passes
   `/graphql` on to Render, so the login cookie belongs to the shop's own address. Vercel serves https.
5. **Uptime check:** the server cannot report being down, so add a free monitor (e.g. UptimeRobot) on
   `https://<backend>/health`, which answers 200 while the database is reachable and 503 when not, with its
   Telegram alert turned on.
6. **First check:** open the app, sign up the Owner, and keep the recovery code. A "Server started" message on
   Telegram shows alerts work; the next morning's backup file shows backups work.

### Alerts

With `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` set, the Owner's Telegram gets a message when an unexpected error
happens (each kind at most once every 10 minutes), when the server starts (after a deploy, or a crash), when it
crashes, when the database connection is lost and when it is back, and when a backup fails.

### Backups

Render runs `yarn backup` every night at midnight Tanzania time: the whole database, as one `.json.gz` file, is
sent to the Telegram chat. Keep that chat, and keep it private: it is the shop's whole history, staff phone numbers
and PIN hashes included (a short PIN can be found from its hash by someone with time and the file). To put the database back as it was in one of
those files (everything saved since is lost):

```sh
yarn restore pimp-backup-2026-12-19T21-00Z.json.gz        # says what the file holds, changes nothing
yarn restore pimp-backup-2026-12-19T21-00Z.json.gz --yes  # replaces the data, then restart the server
```

Run it with the production `MONGODB_URI` in `.env` (or from the Render shell). Try it once on a test database, so
it is known to work before it is needed. Atlas's own backups (on paid clusters) are a second copy.

### On your own server instead

Behind HTTPS (Caddy or nginx) on the same machine as the Next.js app, with `TRUST_PROXY=true`; make that proxy write
the device's address into `X-Forwarded-For` (Caddy does by default; nginx:
`proxy_set_header X-Forwarded-For $remote_addr;`). Build the frontend with `API_URL=http://127.0.0.1:4000`. MongoDB
must run as a replica set. Schedule `yarn backup` nightly with cron.

## Owner forgot their PIN

At sign-up the Owner gets a **recovery code** (e.g. `7K3M-Q9TD-2XHC-WP4R`) to write down and keep away from the
till. "Forgot PIN?" on the login page takes the phone number, that code and a new 6-digit PIN, even while the
account is locked, and logs the Owner in. The code is then used up and a new one is shown. An Owner can make a new
code from the account menu at any time (the old one stops working); Owners without one are reminded in the app.
Staff who forget their PIN ask the Owner for a PIN-reset link (Staff page).

An Owner with no recovery code can still be reset on the server, as a last resort:

```sh
yarn reset-pin 0754000000
```

It prints a new random 6-digit PIN, unlocks the account and logs it out everywhere, and writes the change to the
audit log. Log in with it, then choose your own PIN.
