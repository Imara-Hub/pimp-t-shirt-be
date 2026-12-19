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

Run `yarn codegen` after changing any `schema.graphql`.

## Environment (`.env`)

Create a `.env` file at the repo root (it is gitignored, never commit it):

| Variable      | Required | Default       | Notes                                                        |
| ------------- | -------- | ------------- | ------------------------------------------------------------ |
| `NODE_ENV`    | no       | `development` | `development`, `test` or `production`                        |
| `PORT`        | no       | `4000`        |                                                              |
| `MONGODB_URI` | yes      |               | Replica set, e.g. `mongodb://localhost:27017/pmt?replicaSet=rs0` |
| `JWT_SECRET`  | yes      |               | At least 32 characters                                       |
| `COOKIE_SECURE` | no | `true` in production | Send the login cookie over https only. Set `false` only for a server reached over plain http on the shop's network |
| `CLOUDINARY_CLOUD_NAME` | no |         | With the two below, turns on "Upload design" on new print orders |
| `CLOUDINARY_API_KEY`    | no |         | Digits, from the Cloudinary dashboard                        |
| `CLOUDINARY_API_SECRET` | no |         | Stays on the server; only signatures go to the browser       |

## First Owner

While the shop has no accounts, `setupStatus` returns `needsSetup: true` and the app shows sign-up. The
`signUpOwner` mutation creates the first Owner and logs them in; it refuses once any account exists. The
Owner then creates the other staff with `createUser`.

## Logins

- **The login lives only in a cookie** (`pmt_session`): HttpOnly, so the page's scripts never see it, and
  SameSite=Strict, so other sites cannot send it. `login`, `signUpOwner` and `changeMyPin` set it; it lasts 12
  hours. An `Authorization` header is ignored.
- **`logout`** clears the cookie and ends every session of that user, on every device.
- **PINs:** 4 or 6 digits, but Owners and Managers need 6. An Owner or Manager still on a 4-digit PIN (from before
  this rule) can log in, but `me.mustChangePin` is true and everything else answers `PIN_CHANGE_REQUIRED` until
  they choose a 6-digit PIN with `changeMyPin`. Making someone a Manager needs a 6-digit PIN for them first.

## Limits

- **Logins:** an address that gets the phone number or PIN wrong 10 times in a minute waits out the minute; right
  PINs are never counted, so staff logging in normally are never held up. On top of that, an account locks after 5 wrong PINs in a row,
  for longer each time: 15 minutes, then 1 hour, then 24 hours, until a successful login (the Owner can unlock it at
  once by setting a new PIN on the Staff page).
  The address is the connecting socket's unless `TRUST_PROXY=true` (see Deploying), so without it every device
  behind the Next.js app shares one address. The count lives in memory and resets on restart.
- **Query depth:** operations nested more than 8 fields deep are refused; introspection is not counted.

## Deploying

1. **MongoDB as a replica set.** Sales, payments and stock changes run in transactions, which need one (a
   single-node replica set is fine). The server warns at start-up if it is not one.
2. **Backend:** set `NODE_ENV=production` in its `.env`, with a fresh `JWT_SECRET` (at least 32 random
   characters) and the production `MONGODB_URI`, then `yarn install` and `yarn start`. In production GraphiQL is
   off and unexpected errors reach the app only as "Something went wrong", with no internal details. Leaving
   `NODE_ENV` out means development: GraphiQL open to anyone who can reach the server, and error details shown.
3. **Frontend (pimp-fr):** `API_URL` is read when the app is **built**, so build it with the backend's address,
   e.g. `API_URL=http://127.0.0.1:4000 yarn build`, then `yarn start`. The browser only talks to the Next.js app,
   which passes `/graphql` on to the backend, so the backend port need not be open to the outside.
4. **HTTPS** in front of the Next.js app (e.g. Caddy or nginx), since PINs and the login cookie cross the network (the cookie is https-only in production, see `COOKIE_SECURE`). Make that
   proxy write the device's address into `X-Forwarded-For` (Caddy's `reverse_proxy` does by default; in nginx,
   `proxy_set_header X-Forwarded-For $remote_addr;`), and set `TRUST_PROXY=true` in the backend's `.env`. The login
   limit then holds back only the device getting PINs wrong, not the whole shop. Leave it unset without such a
   proxy: a browser could then claim any address.
5. **Backups** of the MongoDB database: it holds every sale, payment and stock change.

## Owner forgot their PIN

Only an Owner can reset PINs in the app, so an Owner who forgets theirs (and has no second Owner to do it) resets
it on the server:

```sh
yarn reset-pin 0754000000
```

It prints a new random 6-digit PIN, unlocks the account and logs it out everywhere, and writes the change to the
audit log. Log in with it, then choose your own PIN on the Staff page.
