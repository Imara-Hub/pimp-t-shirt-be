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
| `CLOUDINARY_CLOUD_NAME` | no |         | With the two below, turns on "Upload design" on new print orders |
| `CLOUDINARY_API_KEY`    | no |         | Digits, from the Cloudinary dashboard                        |
| `CLOUDINARY_API_SECRET` | no |         | Stays on the server; only signatures go to the browser       |

## First Owner

While the shop has no accounts, `setupStatus` returns `needsSetup: true` and the app shows sign-up. The
`signUpOwner` mutation creates the first Owner and logs them in; it refuses once any account exists. The
Owner then creates the other staff with `createUser`.

## Limits

- **Logins:** 10 tries a minute per connecting address, on top of locking an account for 15 minutes after 5 wrong
  PINs. The address is the socket's, never `X-Forwarded-For` (the Next.js rewrite passes on whatever the browser
  sent), so behind the Next.js app all logins share the one limit. The count lives in memory and resets on restart.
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
4. **HTTPS** in front of the Next.js app (e.g. Caddy or nginx), since PINs and tokens cross the network.
5. **Backups** of the MongoDB database: it holds every sale, payment and stock change.

## Owner forgot their PIN

Only an Owner can reset PINs in the app, so an Owner who forgets theirs (and has no second Owner to do it) resets
it on the server:

```sh
yarn reset-pin 0754000000
```

It prints a new random 6-digit PIN, unlocks the account and logs it out everywhere, and writes the change to the
audit log. Log in with it, then choose your own PIN on the Staff page.
