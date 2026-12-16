# Mental Health Goals Programme — mentalhealthgoals.co.uk

The public website for the **Mental Health Goals Programme (MHGP)** — a £50M UK Government-backed
national programme transforming mental health research. Built with [Next.js](https://nextjs.org)
and [Payload CMS](https://payloadcms.com) (based on the official Payload website template),
designed for deployment on Vercel.

## Stack

- **Next.js 16** (App Router) + **Payload 3** in a single app — the CMS admin lives at `/admin`
- **PostgreSQL** via `@payloadcms/db-postgres` (local Postgres in dev, Neon/Vercel Postgres in production)
- **Tailwind CSS 4** with a custom MHGP design system (Fraunces display + Inter body, petrol/amber palette)
- Payload plugins: SEO, redirects, form builder, search, nested docs; Vercel Blob storage for media in production

## Local development

Requirements: **Node 24.21.0 or later in the Node 24 line** (see `.nvmrc`), pnpm, a local **PostgreSQL 17** server, and the Vercel
CLI.

**First time on this project?** [ONBOARDING.md](ONBOARDING.md) covers access, credentials and the
one-time setup. Once that is done:

```bash
nvm install
nvm use
pnpm install
pnpm bootstrap
pnpm dev
```

`pnpm bootstrap` checks your tools, writes a `.env.local`, creates the database and fills it —
either with a copy of production, or with the test fixture if you have no production access yet.

The site runs at [http://localhost:3000](http://localhost:3000) and the admin panel at
[http://localhost:3000/admin](http://localhost:3000/admin). Configuration lives in `.env.local`,
and `.env.example` documents every variable.

## How it works

### Where content comes from

**The production CMS is the source of truth.** Everything editors change lives there, and it
flows down to laptops — never up from the repository.

```bash
pnpm sync:db      # copy production's content into the local database
pnpm payload migrate   # if this branch has migrations production does not
pnpm sync:media   # download the files that content refers to
```

`sync:db` drops and recreates the local database and refuses any target that is not localhost. It
leaves personal data behind by default — no users, no sessions, no form submissions — and then
creates a local admin from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env.local`
(`pnpm local:admin`), so you can log in to `/admin` straight away. Without those two settings,
`/admin` offers to create the first user instead. `sync:media` needs no credentials; the blob store
is public-read.

There is no way to push content the other way, and that is deliberate. The repository holds no
copy of the site's content to overwrite production with.

Restart `pnpm dev` after a sync. Globals are cached per server process, so a running dev server
keeps serving the ones it read at startup.

Full detail, including what each script is allowed to touch, is in
[`scripts/README.md`](scripts/README.md).

For a routine CMS update, follow [`scripts/CONTENT-PATCH.md`](scripts/CONTENT-PATCH.md):
prepare reviewed copy/actions in `temp/<change>/`, then give the editor one
`pnpm content:run --plan temp/<change>/plan.json --apply --allow-production` command.
It prompts locally for the CMS login, backs up and checks the writes, and verifies
the result. Complete the separate live website review afterwards. CMS-only updates
do not require a Git branch or a new deployment.

### Changing the schema

The schema comes from the committed migrations in `src/migrations`, in every environment
including local development. Payload's automatic push is off, so a collection change does nothing
to your database until you write the migration for it:

```bash
pnpm payload migrate:create <name>   # needs a real terminal
pnpm payload migrate
pnpm generate:types
```

Commit all three. `pnpm check:migrations` runs on every push and in CI, and fails if the config
and the migrations disagree.

### Users & roles

Users have a **role**: `admin` (manage users) or `editor` (manage content only).
The first account ever created is automatically an admin; accounts created after that default to
editor unless an admin grants the admin role. Admins use **Admin → Users → Create New** to send
an invitation: the recipient chooses their own password using a one-hour, single-use link.
Pending accounts show a **Resend invitation** action. Editors can read and update only their own
account; only admins can unlock accounts or manage other users.

See [CMS accounts and recovery](scripts/CMS-ACCOUNTS.md) for invitation handling, environment
settings, testing and deployment checks. Existing accounts and passwords remain active.

### Email

Payload sends email through [Resend](https://resend.com), using `RESEND_API_KEY` and the verified
sender `noreply@mentalhealthgoals.co.uk`. Account emails fail explicitly when delivery is not
configured; reset links and message bodies are never printed to the console.

Outside Vercel Production, **account invitations and password resets require
`PAYLOAD_AUTH_EMAIL_TEST_TO`**, a private test mailbox. They all go there, regardless of the
user's address. The general form override does not enable account mail. Production ignores both
test overrides and sends to the actual recipients.

Contact-form notifications retain their separate `EMAIL_OVERRIDE_RECIPIENT` setting. A preview
without that override sends no form mail. With it, team notifications go to the override, while
form auto-replies go to the address the tester entered. Without a Resend key, form delivery is
skipped with a log message. The production notification recipient is stored on the form in the
CMS, so confirm it with the team before go-live.

Reset links use an explicit Payload server URL: the deployment's `VERCEL_URL` for previews,
and `NEXT_PUBLIC_SERVER_URL` (falling back to `VERCEL_PROJECT_PRODUCTION_URL`) for production.
For local work, set `NEXT_PUBLIC_SERVER_URL` to the local origin and port. See the account
runbook for a controlled inbox test before inviting staff.

Every email a form sends goes out in a branded frame: the programme lockup from **Globals →
Brand & Logo**, the editor's message, and a footer with the site and privacy links. Where the
message uses `{{*:table}}`, the table is rebuilt from the form itself: its field labels, the option
a person chose rather than its stored value, Yes or No for a box, and a link to the record in the
CMS
(`src/utilities/emailTemplate.ts`, applied through the form builder's `beforeEmail` hook in
`src/utilities/formEmails.ts`). The lockup image is always fetched from
`www.mentalhealthgoals.co.uk`, whichever environment sent the email — an email is opened long
after it is sent, a local build's URL is localhost, and deployment URLs sit behind SSO.
Editors need do nothing. If the frame ever fails to build, the message goes out plain
rather than not at all.

Scheduled publishing is disabled: on Vercel nothing runs Payload's jobs queue, so scheduled
publishes would silently never fire. To enable it, add a `vercel.json` cron hitting
`/api/payload-jobs/run` (Vercel Pro for minute-level schedules), set `schedulePublish: true` on
Pages/Posts, and create the migration it asks for.

## Content model

| Type                | What it's for                                                                                                                                                                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pages**           | Layout-builder pages (hero + blocks). Home, About, Workstreams, DIGIT, For industry, Patients & public, People, Industry Engagement Forum, Contact, Accessibility statement, Privacy notice                                                    |
| **Posts**           | News & events, listed at `/posts`                                                                                                                                                                                                              |
| **Workstreams**     | Records for the three DIGIT strands and the other three national workstreams. The index groups these into four national workstreams, with DIGIT linking to its existing Page. Each names its own **Leads**, the only people listed on its page |
| **People**          | Team cards in three sections, shown by workstream and then surname (`order` sorts the admin list only)                                                                                                                                         |
| **Media**           | Uploads (local `public/media` in dev, Vercel Blob in production)                                                                                                                                                                               |
| **Header / Footer** | Navigation globals                                                                                                                                                                                                                             |
| **Brand & Logo**    | Global controlling which logo mark the whole site uses                                                                                                                                                                                         |

Custom blocks available in the page layout builder: **Stats** (big-number tiles),
**Workstreams** (cards or detailed list), **People** (team grid), **Event Details**
(facts / agenda / outcomes — used on the Industry Engagement Forum page), plus the template's
Content, Call to Action, Media, Archive and Form blocks.

Inside page text, insert the **Programme email** inline block rather than typing the programme's
address: it shows whatever **Settings → Programme details** holds, so the address is changed in
one place.

To link text to a PDF (slides, a report), select the text, choose **Link → Internal Link**, and
pick the PDF from Media — or upload it there with the **+** button (it still needs Alt text). The
picker lists PDFs only, newest first. Don't type the file's address or size: the site adds the type
and size to the link itself, as in "Slides (PDF, 2.3 MB)". Older links typed as a Custom URL to
`/api/media/file/…` keep working but show only what was typed.

## Branding & the logo

The site ships with five logo marks and a Payload global that decides which one
is in use. Change it in the admin under **Globals → Brand & Logo**; the header,
footer, browser tab icon, app icons and social sharing card all follow the same
setting, and the field shows a live preview of each option.

| Variant              | Mark                                                                               |
| -------------------- | ---------------------------------------------------------------------------------- |
| `summit` _(default)_ | **Summit M** — rising peaks forming an M, amber goal above the summit              |
| `sunInCol`           | **Sun in the Col** — the same mountain with round shoulders, holding the amber sun |
| `rings`              | **Concentric Rings** — the original launch mark                                    |
| `writtenInWater`     | **Written in Water** — Summit M with a translucent H and G standing alongside it   |
| `goalInWater`        | **Goal in the Water** — mountain and H on the shore, the amber G reflected below   |

Geometry lives in `src/brand/marks.ts` and colours in `src/brand/tokens.ts`.
That module is the single source of truth: the React components in
`src/components/Logo` and the exported files are both generated from it, so they
cannot drift apart. The ridge motif works the same way — `src/brand/ridge.ts`
feeds both `src/components/Ridge` on the page and the placeholder imagery
generator.

```bash
# Regenerate every static asset (favicons, app icons, avatars, OG cards, lockups)
pnpm generate:brand
```

This writes ~18 files per variant into `public/brand/<variant>/` — see
[`public/brand/README.md`](public/brand/README.md) for the full inventory, clear-space
and minimum-size rules, and a note on converting lockup type to outlines
before sending artwork to print.

## Deploying to Vercel

1. **Push this repo to GitHub** and import it into Vercel.
2. **Create a Postgres database** — in Vercel: Storage → Create → Postgres (Neon). This adds
   `DATABASE_URL` (or `POSTGRES_URL` — if so, copy its value into a `DATABASE_URL` env var).
3. **Create a Blob store** — Storage → Create → Blob. This adds `BLOB_READ_WRITE_TOKEN`, which
   automatically switches media uploads to Vercel Blob. **Give preview deployments their own
   store** (create a second Blob store and scope each store's token to one environment): unlike
   the database, Blob has no preview branching, so with a shared store a preview's media
   uploads and deletes act on the same files production serves. Done: the stores are
   `blob-mentalhealthgoals-prod` and `blob-mentalhealthgoals-preview`. The cost is that previews
   start with none of production's files — run `pnpm blobs:mirror` after uploading anything real.
4. **Set the remaining environment variables** (Project → Settings → Environment Variables):
   - `PAYLOAD_SECRET` — a long random string (generate with `openssl rand -hex 24`)
   - `NEXT_PUBLIC_SERVER_URL` — `https://www.mentalhealthgoals.co.uk` (the canonical host; the bare domain redirects to it)
   - `PREVIEW_SECRET` — a random string (validates draft preview requests)
   - `CRON_SECRET` — optional. Nothing schedules a job here, and without it the jobs
     endpoint denies unauthenticated callers rather than opening up. Set it only if
     scheduled publishing is turned on.
   - `RESEND_API_KEY` — from Resend, once the domain is verified there (email sending)
5. **Set the build command** to `pnpm build:deploy` (Project → Settings → Build & Development).
   This runs the database migrations before building. Safe for previews too: the Neon
   integration's **preview branching** is enabled, so each preview deployment gets its own
   copy-on-write database branch — preview builds migrate (and their admin panels write to)
   that branch, never the production database. Keep preview branching enabled; without it,
   preview builds would run unmerged branch migrations against production.
6. **Deploy**, then create the first admin account at `https://www.mentalhealthgoals.co.uk/admin`
   (the first user is automatically an admin) and add the content through the CMS. Never point a
   local `.env.local` at the production database; every script here refuses a non-local target,
   and that is the reason why.
7. **Point the domain**: Project → Settings → Domains → Add Existing `www.mentalhealthgoals.co.uk`
   with "Redirect apex domains to www" ticked, which adds both hosts with www as the canonical one.
   Then at the registrar (GoDaddy): an A record at `@` and a CNAME at `www`, both with the values
   Vercel shows. Leave the Resend email records and the nameservers alone.

**How production deploys.** Vercel's Git integration is switched off for `main` in
`vercel.json`; other branches get a preview on push, with the Dependabot exception below. Production is deployed by the
last job of `.github/workflows/ci.yml`, once every other job has passed on `main`, through a
Vercel deploy hook (the `VERCEL_DEPLOY_HOOK_URL` repository secret). One merge never starts
that run: Dependabot's auto-merge is pushed with the Actions token, which starts no workflows,
so `deploy-catch-up.yml` checks `main` hourly and starts CI for any commit that never got a
run — and because the deploy is part of that run, it deploys too. To deploy `main` by hand:
`gh workflow run ci.yml --ref main`.

**Dependabot previews.** `ignoreCommand` in `vercel.json` skips Vercel builds for `dependabot/*`
branches. A batch of Dependabot PRs once used up Neon's preview-branch limit, and CI already
covers routine updates. The exception is the Payload group (`dependabot/npm_and_yarn/payload-*`):
it is never auto-merged, it needs a person to check `/admin` on its preview, and it is a single
PR. A skipped build still shows as a green "Vercel" check on the PR, so open the preview before
trusting it.

To preview any other Dependabot update, such as a major version, push its commit under another
branch name with an empty commit on top. Vercel does not rebuild a commit it has already skipped,
whatever the branch is called.

```bash
git fetch origin
sha=$(git rev-parse origin/<dependabot-branch>)
git push origin "$(git commit-tree "$sha^{tree}" -p "$sha" -m 'Preview a Dependabot update'):refs/heads/check/<name>"
```

Merge the Dependabot PR itself, then delete the `check/` branch; that also removes its preview
database.

## Useful scripts

| Script                               | What it does                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| `pnpm dev`                           | Dev server with HMR                                                                 |
| `pnpm build` / `pnpm start`          | Production build / serve                                                            |
| `pnpm build:deploy`                  | Migrate then build (Vercel build command)                                           |
| `pnpm bootstrap`                     | Fresh clone to running site: tools, `.env.local`, database                          |
| `pnpm sync:db`                       | Copy production's content into the local database                                   |
| `pnpm sync:media`                    | Download the files that content refers to into `public/media`                       |
| `pnpm local:admin`                   | Create the local admin from `SEED_ADMIN_*` (run by `sync:db`; localhost only)       |
| `pnpm blobs:mirror`                  | Copy the production blob store into the preview one (owner-only)                    |
| `pnpm content:snapshot`              | Baseline every editable collection from a deployment into a plan dir                |
| `pnpm content:editor create\|delete` | Temporary editor on a preview DB branch — the isolation canary                      |
| `pnpm content:patch`                 | Apply a reviewed content plan (dry run by default) — see `scripts/CONTENT-PATCH.md` |
| `pnpm content:verify`                | Prove a deployment shows what the plan says; derived from the plan                  |
| `pnpm content:run`                   | One-command CMS handoff with local login prompt, backups and verification           |
| `pnpm generate:types`                | Regenerate `src/payload-types.ts` after schema changes                              |
| `pnpm generate:email-lockup`         | Photograph the header lockup for email, every variant (needs the site running)      |
| `pnpm generate:brand`                | Regenerate all logo asset files in `public/brand`                                   |
| `pnpm payload migrate:create <name>` | Create a migration after changing collections/fields                                |
| `pnpm lint` / `pnpm typecheck`       | ESLint / TypeScript                                                                 |
| `pnpm format` / `pnpm format:check`  | Prettier write / verify                                                             |
| `pnpm fixture`                       | Load the test fixture into the local database (wipes content)                       |
| `pnpm test:int` / `pnpm test:e2e`    | Vitest integration tests / Playwright e2e (port 3210)                               |
| `pnpm check:types-drift`             | Fail if `payload-types.ts` is stale                                                 |
| `pnpm check:migrations`              | Fail if the Payload config has schema changes with no migration                     |

### Running the tests

The end-to-end suite brings its own content — invented people and institutions,
shaped to exercise every path the site renders — rather than asserting on the real
programme's copy. Load it first:

```bash
pnpm fixture     # replaces all content with the test fixture
pnpm test:e2e
```

`pnpm fixture` wipes every collection, so run it against a local database you are
happy to lose, not one you have just synced from production. If a dev server is
already running, stop it and `rm -rf .next` first: Next caches the partner and
global queries on disk, and a stale cache makes the suite fail against content
that is no longer in the database.

## Quality gates

Builds check the Node runtime before compiling; deployment builds also check it before
migrations. Node's built-in Undici needs its own security update independently of npm packages.
See [`scripts/DEPENDENCY-SECURITY.md`](scripts/DEPENDENCY-SECURITY.md) for the reviewed dependency
overrides, advisory assessment and the process for future security alerts.

Three layers keep the foundations sound:

1. **pre-commit** (husky + lint-staged): ESLint `--fix` and Prettier run on staged files.
2. **pre-push**: `pnpm typecheck`, `pnpm check:types-drift` and `pnpm check:migrations`.
   Migration parity uses disposable local databases and checks both local-file and Blob-enabled
   schemas. An invented Blob token enables the config check; no files are uploaded.
3. **CI** (GitHub Actions, on every PR and push to main): lint + format check, typecheck,
   types drift, integration tests, **migration parity** (committed migrations must reproduce
   the exact schema the Payload config defines), a full production build mirroring Vercel's
   `build:deploy`, and the Playwright e2e suite — each against a fresh Postgres.

If you change collections or fields: run `pnpm payload migrate:create <name>` and
`pnpm generate:types`, and commit both — CI fails otherwise.

## Notes

- The `docs/` folder (source materials) is deliberately untracked — it contains internal
  documents that should not be published.
- Site content was drafted from the MHGP brochure and programme documents. **Review all copy,
  names and contact details with the team before go-live.**
- Some images in the Media library are **generated placeholders, not photographs** — the ridge
  motif drawn from `src/brand/ridge.ts`. They exist so the layouts hold something on-brand until a
  shoot happens. **Commission real photography before launch** and replace them in the admin; no
  code change is needed to swap them. Permission notes for a partner's logo live on the partner's
  own record in the CMS (the admin-only "usage note" field).
- **How images are served:** pages hand the _original_ upload to Next's image optimizer, which
  resizes per viewport/DPR on demand and caches the result. Payload generates only two
  derivatives — `og` (the social-sharing card) and `thumbnail` (the admin preview). Don't judge
  image quality by opening a `/api/media/file/…` derivative directly; the original is what
  visitors see.
- **Editing an image in the library saves a new file.** A crop or a moved focal point on an image
  that is already uploaded is stored under the next name (`photo-1.jpg` → `photo-2.jpg`) and the
  old files are removed; pages follow the record, so nothing needs re-linking. It is done this
  way because a file overwritten in place stays cached under its old address — by the CDN for up
  to a year — and the next edit would be made from that stale copy
  (`src/hooks/attachStoredImageForEdits.ts`, payloadcms/payload#15267).
- A **Content-Security-Policy runs in report-only mode** (production builds only): nothing is
  blocked, violations are POSTed to `/csp-report` and appear in the Vercel function logs (search
  for `csp-report`). Once the logs stay quiet across real editing sessions, rename the header in
  `next.config.ts` to `Content-Security-Policy` to enforce it.
- The **Accessibility statement** and **Privacy notice** pages are drafts containing
  `[square-bracket placeholders]` (data controller, retention period, DPO contact, dates) that
  must be completed — and the wording confirmed with KCL information compliance — before launch.
