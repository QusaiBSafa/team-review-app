# Team Review

A private feedback log for team leads. Add your team, write a quick positive, negative or neutral note when something happens, and look back at anyone's history before a one-to-one or a review.

**Export** on the All feedback page downloads everything that matches the filters as a PDF or CSV: positive entries first, then negative, then notes.

**Jira** is optional. Each lead connects their own Jira Cloud site, picks a board and chooses which ticket types count. The dashboard then has a tab per person: tickets and story points done and moved to QA in each sprint, time spent on each ticket, and a warning for tickets that take too long. The app only reads from Jira.

## Run it locally

You need Node.js 22 or newer and a PostgreSQL database.

```bash
npm install
cp .env.example .env.local   # then fill in both values
npm run db:migrate
npm run dev
```

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `DATABASE_URL_UNPOOLED` | Optional direct connection, used for migrations. Neon sets it on Vercel |
| `BETTER_AUTH_SECRET` | Random secret that signs sessions. Create one with `openssl rand -base64 32`. It also encrypts the saved Jira tokens, so after changing it each lead has to connect Jira again |
| `APP_HOST` | Only for a custom domain, for example `feedback.example.com` |

## Commands

- `npm run typecheck` and `npm run lint` check the code.
- `npm test` checks the rules that turn Jira history into sprint numbers.
- `npm run db:generate` writes a new migration after you edit `src/db/schema.ts`.
- `npm run test:e2e` walks through the app in Chrome. Start it first with `npm run build && npm start`, using a throwaway database.
- `npm run test:e2e:jira` does the same for the Jira pages, with a stand-in for Jira. Start the app with `NODE_OPTIONS="--import ./tests/fake-jira.mjs" npm start`.

## How it is put together

- `src/lib/queries.ts` holds every read and `src/lib/actions.ts` every write. Each one starts from the signed-in lead, so leads only reach their own data.
- `src/lib/auth.ts` sets up email and password login with Better Auth.
- `src/lib/export/` builds the PDF and CSV files. PDFKit draws the PDF, and `pdf-text.ts` handles Arabic and mixed lines. The fonts are in `src/assets/fonts/`, under the SIL Open Font License.
- `src/lib/jira/` holds the Jira link. `client.ts` talks to Jira, `sync.ts` copies the sprints into the database, and `stats.ts` has the counting rules. The dashboard updates the copy when it is more than 15 minutes old.
- `src/components/workspace.tsx` owns the add and edit windows, which open over any screen.

## Deployment

Vercel deploys the `main` branch. Production builds apply new migrations from `drizzle/` before building. Preview builds never change the database.
