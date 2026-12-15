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
| `yarn seed:owner`| Create the first Owner account (see below)                     |

Run `yarn codegen` after changing any `schema.graphql`.

## Environment (`.env`)

Create a `.env` file at the repo root (it is gitignored, never commit it):

| Variable      | Required | Default       | Notes                                                        |
| ------------- | -------- | ------------- | ------------------------------------------------------------ |
| `NODE_ENV`    | no       | `development` | `development`, `test` or `production`                        |
| `PORT`        | no       | `4000`        |                                                              |
| `MONGODB_URI` | yes      |               | Replica set, e.g. `mongodb://localhost:27017/pmt?replicaSet=rs0` |
| `JWT_SECRET`  | yes      |               | At least 32 characters                                       |
| `OWNER_NAME`, `OWNER_PHONE`, `OWNER_PIN` | seed only | | Used once by `yarn seed:owner`; remove the PIN afterwards |

## First Owner

Set `OWNER_NAME`, `OWNER_PHONE` (e.g. `0754000000`) and `OWNER_PIN` (4 to 6 digits) in `.env`, then run
`yarn seed:owner`. It refuses to run once an Owner exists. Log in with the `login` mutation and send the
token as `Authorization: Bearer <token>`; the Owner then creates the other staff with `createUser`.
