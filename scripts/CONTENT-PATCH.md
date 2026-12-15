# Programmatic content changes

For routine CMS updates, prepare a reviewed plan and give Eoin **one command** to
run with his production CMS login. The repository stores the mechanism; plans,
copy, source snapshots, assets and receipts stay in gitignored `temp/<change>/`.
Production is the source of truth. Never upload a local database or put content
in migrations.

## Default workflow: reviewed plan, user-run command

1. **Investigate without writing.** Read the request, current CMS content and
   authoritative sources. Record approved scope and exclusions. Check related
   content together: a name/role correction may also affect a bio and photo alt
   text; a new partner needs links, placements and an asset decision.

   Read public published content without asking for a CMS login:

   ```sh
   pnpm content:snapshot --deployment mentalhealthgoals.vercel.app --dir temp/<change> --public
   ```

   This includes partners and Media file records, but omits private fields such
   as `usageNote` and unpublished drafts. The user-run patcher authenticates and
   checks latest drafts before any content write. An authenticated snapshot is available when
   needed; local seed accounts are not production accounts.

2. **Prepare the complete handoff.** Adapt `scripts/content-plan.template.ts` and
   use `scripts/lib/content-plan.ts`. It writes `plan.json`, a readable
   `review.md` and a completion checklist `qa.md`. `review.md` must cover copy,
   name changes, structural changes, partner relationships and any creations.
   Resolve existing partner IDs to names in the accompanying explanation.
   Write `RUN.md` with approved scope, sources, the single command, expected
   result, recovery guidance and any manual steps in their execution order.
   State missing artwork/permissions and any unsupported action now, before the
   user runs the command. Never present a partial script as the complete update.

3. **Validate before handoff.** These commands do not need a CMS login or write
   content. The second exercises the real Vercel metadata and public CMS
   transport, so an offline mock cannot hide a broken CLI invocation:

   ```sh
   pnpm content:run --plan temp/<change>/plan.json --validate
   pnpm content:run --plan temp/<change>/plan.json --preflight
   ```

   Complete the copy/action review before production apply. Routine CMS-only
   changes do not require a Git branch/push, preview deployment, database reset,
   canary or browser-based admin editing. If there is a concrete reason to use a
   preview, explain it and follow the separate workflow below.

4. **Give the user one command once the plan is approved:**

   ```sh
   pnpm content:run --plan temp/<change>/plan.json --apply --allow-production
   ```

   The runner defaults to the permanent `mentalhealthgoals.vercel.app` alias and
   validates that it resolves to this project's READY production deployment.
   It checks transport before prompting, asks for the CMS email and hidden
   password, checks every target, backs up original target documents, applies
   the plan, reads each write back, and runs API/page verification. Credentials
   are not arguments, shell-history entries or a persistent credential file.
   Private temporary request/config files are removed and the session is logged
   out at completion. Do not ask for passwords in chat, use a credentials helper
   that saves them, or try browser login after a CLI authentication failure.

   Without `--apply` it is a dry run. `--verify-only` checks an already-applied
   plan without content writes. `--deployment <exact-host>.vercel.app` selects
   another deployment; previews still require the isolation canary. `--reverse`
   restores reviewed fields with the same fences. Created partners, people and
   uploaded files stay in the CMS.

5. **Review the live website after the user runs the command.** Follow the
   checklist below and record dated evidence in `qa.md`. Browser use is useful
   here for read-only inspection. The runner reports automated verification and
   leaves `liveWebsiteReview` pending in `run.json`; it cannot certify layout,
   optical logo size, factual completeness or manual steps.

Keep the change directory. Each apply/verify run has its own timestamped
`backups/` directory with the reviewed input, original documents/write receipt,
`resolved-plan.json`, `verification.json` and `run.json`. The resolved plan
replaces new-partner and new-file references with actual CMS IDs and can be
used with the low-level verifier/patcher. `review.md` describes the proposal; dated receipts
and `qa.md` record what actually happened.

## Tools and supported scope

| Tool                          | Purpose                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm content:run`            | Prompted user handoff; dry run by default, explicit production apply, automatic verification |
| `pnpm content:snapshot`       | Published public baseline with `--public`, or authenticated latest drafts                    |
| `scripts/lib/content-plan.ts` | Build a plan, readable review and completion checklist                                       |
| `pnpm content:patch`          | Low-level patch; credentials in environment, `--apply`, `--allow-production`, `--backup-dir` |
| `pnpm content:verify`         | Check rendered pages and exact authenticated fields/version history                          |
| `pnpm content:editor`         | Temporary editor used only for isolated preview testing                                      |

The maintained runner supports reviewed copy and existing-person name corrections,
both workstream partner rows, page partner blocks, new partners with declared
logos, and new Delivery Team profiles with declared headshots. It links to PDFs
and uploads declared PDF, JPEG and PNG files to Media (up to 4 MB each). Other
CMS operations require their own workflow. Describe any manual CMS steps precisely in
`RUN.md`, with the file, target record/field and whether to do them before or
after the command. Do not call them impossible just because this tool lacks the
operation. Extend the mechanism only when the requested scope actually needs it.

### Declaring a new programme partner

Add optional `createPartners` to the same version-1 plan. Use a unique reference
as a whole entry in a workstream's `after.leadPartners` or `after.partners` array,
or the `partners` array in a `partnerLogos` block. Each new partner needs at least
one such placement.

```json
{
  "reference": "__PARTNER_EXAMPLE__",
  "data": {
    "name": "Example programme partner",
    "url": "https://example.org/",
    "role": "partner",
    "showInFooter": false,
    "usageNote": "Text credit while artwork approval is pending.",
    "order": 40
  }
}
```

`name`, HTTPS `url`, `role`, `showInFooter: false` and `usageNote` are required.
Use `role: "partner"` for programme partners and `role: "delivery"` for a new
delivery organisation credited exclusively in `leadPartners`. Optional fields
are `strapline`, numeric `order`, and `logo` referencing a declared JPEG or PNG
upload. With a logo, `logoScale` accepts 0.5 to 2. Record the artwork source and
permission in `usageNote`. Pass `{ createPartners, uploadMedia }` as the fifth
argument to `writePlan`. A matching existing partner is reused. An unexpected
value or duplicate stops the run.

### Adding Delivery Team profiles

Use `createPeople` alongside `uploadMedia` in the plan or in the options to
`writePlan`. Each declaration contains `data` with `name`, `role`,
`organisation`, `group: "delivery"`, one or more reviewed workstream IDs in
`workstreams` and `photo` referencing a declared JPEG or PNG. Use optional
`aliases` for known alternate names. The runner also checks common variants
with and without Dr or Prof. It rejects name conflicts and verifies that the
workstreams exist before any writes.

Optional `bio` is the reviewed plain text for the card's biography dialog,
with no surrounding spaces. Optional `profileUrl` is an HTTPS institutional
profile; it stays in the admin and is not published. Leave `bio` out only when
none was supplied; the card then has no dialog. A record found under the name
must match every declared field, bio included. With no bio declared, a record
that has one is treated as someone else's edit, and the run stops.

The review includes every name, title, affiliation, workstream, portrait,
profile address and full biography.

The runner verifies uploaded bytes and alt text, creates the partners, updates
workstream fields, then creates the Team profiles. A retry reuses matching files
and records. If another editor creates a matching name during the run, inspect
the receipt before retrying. The verifier checks the rendered workstream partner
rows and Team cards, including each declared biography in its card's dialog.
Reversal restores updated fields. Created partners, people
and files remain in the CMS. For a partial apply, use the receipt to determine
what landed before choosing how to recover.

### Linking text to a PDF in Media

A rich-text link can pick a PDF from Media rather than type its address; the
site then links to the file and adds its type and size after the words, as in
"Slides (PDF, 2.3 MB)". `relinkToMedia(field, sources)` turns every custom link
to `/api/media/file/<filename>` under a field into such a link, finding the file
by filename in the snapshot's `sources/media.json`. It removes a type and size
typed at the end of the link's words, which would otherwise show twice, and
returns the filenames it converted: check them against the files you expect. It
stops when a file is missing from Media or is not a PDF, when a size follows
the link outside its words, or when the snapshot has no Media. A file not yet
in Media can be uploaded by the same command: see below.

`review.md` shows what an internal link picks: `[Slides](media:slides.pdf)`,
`[About](page:/about)`, `[Launch](post:/posts/launch)`. `writePlan` names them
from the snapshot beside the plan; anything it cannot name shows by ID
(`media#42`). Before any write the runner checks that each linked file is still
in Media and is a PDF, and page verification expects the type and size the
site adds, from the deployment's own Media records.

### Uploading a PDF to Media and linking to it

For a file that is not in Media yet — late slides, a report — put the PDF in
the change directory (for example `temp/<change>/files/`) and declare it in the
plan script. The command then uploads it before changing any record, and the
links point at it:

```ts
const slides = declareUpload(dir, {
  reference: '__MEDIA_EXAMPLE_SLIDES__',
  file: 'files/Example slides v3.pdf',
  filename: 'example-slides.pdf',
  alt: 'Example slides',
})
const planned = withUploads(sources, [slides])
relinkToMedia(layout, planned) // a typed /api/media/file/example-slides.pdf link
writePlan(dir, name, changes, undefined, { uploadMedia: [slides] })
```

- **At most 4 MB.** Uploads go through a Vercel function with a
  4.5 MB request limit; compress a larger file, or link to it elsewhere. This
  section covers PDFs; JPEG and PNG photographs are under
  [Reviewed photographs](#reviewed-photographs).
- **`filename`** is what the site serves, `/api/media/file/<filename>`:
  lowercase words joined by hyphens, ending `.pdf`. It must not be in Media
  already; `withUploads` refuses one the snapshot has. Link to that file
  instead, or choose another name.
- **`alt`** is required, as in the admin. `mimeType` is `application/pdf`.
- **`file`** is relative to the plan's directory and stays inside it.
  `declareUpload` records the file's size and SHA-256 in `plan.json`: the
  run refuses a file that has changed since the review.
- **`reference`** (`__MEDIA_…__`) of a PDF may appear only as the file an internal link
  picks — `fields.doc.value` with `relationTo: 'media'` — in `after`, and every
  declared upload must be linked from a reviewed change. `relinkToMedia` with
  `withUploads` writes exactly that from a typed address.

`review.md` lists each file — name, size, alt text, hash — and shows links to
it as `media:<filename>`. `--validate` checks the local files; `--preflight` and
the dry run report each as `ready to upload` or `already in Media`. Media is
public, so a clash stops at preflight, before the login prompt.

The run looks Media up by filename. If a file with that name is there and is
the same bytes (same size, then downloaded and hashed), it is reused: a rerun
after a lost response uploads nothing twice. A reused file keeps the alt text
it has in Media; the run notes when that differs from the plan's. A different file under the name
stops the run before anything is written. Otherwise the file is uploaded with
the run's session (`POST /api/media`, multipart `file` and `_payload` with the
alt text), read back by name and hashed again, and only then are the records
changed. The receipt steps each upload `in flight → uploaded → verified`.
`--reverse` restores the links' previous state and never deletes a file;
remove one by hand in the admin only when nothing links to it. Verification
checks each uploaded file's Media record, and fetches its first byte (the file
route does not answer `HEAD`) for status, `application/pdf` and the full size.

A file is public, and listed in Media, the moment it is uploaded — before
anything links to it. Vercel's CDN keeps `/api/media/file/<name>` for up to a
year, and the run's own checks fill that cache. So:

- **A corrected file goes up under a new filename** (`…-v2.pdf`), and the
  links move to it. Re-uploaded under the old name, it would still be served
  as the old file, and the comparison would refuse it.
- **Withdrawing a file** (a speaker asks for their slides back) takes three
  steps: a reviewed plan that unlinks it, deleting it in the admin, then a
  purge of Vercel's CDN cache. Deleting it alone leaves it online. The purge is
  a production setting: ask before touching Vercel.
- **If a run stops** after uploading some files (Ctrl-C, a fence, a failed
  check), run the same command again: it reuses them by hash and carries on.
  Ctrl-C ends the run at once; the receipt shows how far it got, and the
  session expires on its own within two hours. Do not re-snapshot and rebuild in
  between: `withUploads` refuses a name already in Media. If the plan must
  change, drop those files' `declareUpload` — the snapshot now has them, so
  `relinkToMedia` picks them like any other file.
- **`--reverse` needs every declared file** still in Media, unchanged, though
  it writes no file. If one has been replaced or deleted since, restore the
  records from their version history in the admin instead.
- **After a reversal, the same plan is refused** (`Content differs from
reviewed baseline`): rows it had removed come back under new IDs. Re-snapshot
  and rebuild before applying it again.
- **Previews** have their own Blob store: run `pnpm blobs:mirror` after the
  first production upload, or their links fail. **Local copies** keep their
  files in `public/media` instead: `pnpm sync:db`, then `pnpm sync:media`.

## Completion checklist

- Compare the exact approved fields with authenticated CMS data; check for
  drafts, correct relationships and version history. Keep the receipt path.
- Open every affected live URL and every other page that renders the changed
  person, partner or workstream. Inspect desktop and mobile views, text wrapping,
  spacing, loading, links and any interactive biography/details panel.
- Check names, academic titles, roles, **full biographies** and image alt text
  together against current authoritative sources. A role-only patch does not
  prove the rest of the profile is current.
- Open each uploaded file from its live link and check it is the reviewed
  document, with the right alt text in Media.
- Check partner identity, placement, website target and actual logo artwork.
  If a logo is pending, report that clearly before handoff and at completion.
- For a small logo, inspect transparent padding and rendered width/height caps.
  Scaling the CMS value may have no effect at a width cap. Use deterministic
  crop/resize of supplied artwork, preserve the original, verify that a crop
  preserves artwork pixels, and give one clearly named output. Never use
  generative recreation, recolouring or redrawing unless explicitly requested.
- Finish or explicitly report every manual step. Distinguish automated checks,
  visual/editorial checks and anything not verified. Do not say everything is
  checked based solely on HTTP 200s or text-presence checks.

## Separate workflow: when a preview is needed

Use an isolated preview when the content depends on undeployed code/schema,
needs a rendered rehearsal unavailable through existing CMS draft preview, or
when the user requests one. A code change follows the normal repository review
and deployment process; a CMS-only update does not inherit that process just
because these scripts live in Git. Explain the concrete need first. Never
assume a Vercel `preview` label proves database isolation.

1. **Reset the preview database to production.** The preview branch is a
   copy-on-write child of `main`; resetting it makes the baseline production's
   content as of now. The Vercel–Neon integration names it after the git branch:

   ```sh
   neonctl branches reset preview/<git-branch> --parent --project-id royal-feather-31470094
   ```

2. **Redeploy the preview** so `build:deploy` migrates the fresh branch, and note
   the new hostname:

   ```sh
   vercel redeploy <previous-preview-host>.vercel.app
   ```

3. **Create the canary editor** on that branch and load its credentials:

   ```sh
   pnpm content:editor create --dir temp/<plan>
   export MHG_CMS_EMAIL=$(node -e "console.log(require('./temp/<plan>/preview-credentials.json').email)")
   export MHG_CMS_PASSWORD=$(node -e "console.log(require('./temp/<plan>/preview-credentials.json').password)")
   ```

4. **Snapshot the baseline** from the preview, as the tool will read it:

   ```sh
   pnpm content:snapshot --deployment <preview-host> --dir temp/<plan>
   ```

5. **Write the plan script.** Copy `scripts/content-plan.template.ts` to
   `temp/<plan>/plan.ts`, point its import at `../../scripts/lib/content-plan`,
   describe the edits, and run it. It writes `plan.json` and a `review.md` that
   shows only what changed, passage by passage, for sign-off.

6. **Dry run, apply, verify** on the preview, using the same runner:

   ```sh
   pnpm content:run --deployment <preview-host> --plan temp/<plan>/plan.json
   pnpm content:run --deployment <preview-host> --plan temp/<plan>/plan.json --apply
   ```

   Every record must report `ready` (or `already applied`) before anything is
   written. The apply also verifies resolved partner IDs, updated fields and
   rendered text. Look at the pages as well — automated checks do not establish
   that the content is complete or the layout looks right.

7. **Remove the canary:** `pnpm content:editor delete --dir temp/<plan>`.

   The preview editor's generated credentials file is an exception for this
   disposable canary, not a template for storing production login details.

After preview validation, remove the canary and hand over the same approved plan
using the default user-run production command. Merge/deploy any code dependency
first. A Git merge never publishes CMS copy.

## Why the canary

Vercel's `preview` label says which environment a deployment is, not which
database it reads. Preview isolation depends on a store setting — **Create
Database Branch For Deployment → Preview**, which itself needs **Require Active
Resource Before Deploy** on — that reset silently when the project changed
teams, after which preview builds migrated production and a "preview" apply
would have written production content.

The tool does not trust the label. On a preview it accepts only a login with an
`@….invalid` address, which `content:editor` creates directly on the preview
branch and nowhere else. That login succeeding is the proof the deployment
reads its own branch; failing, the run stops before it reads a record. On
production the reverse applies: a canary address there means something is
wrong. Neither check can be switched off.

## What a plan is

`plan.json`: `version: 1`, a `name`, and `changes`, each with

- `collection` — `pages`, `posts`, `workstreams` or `people`;
- `match` — `{ field, value }`: `name` for people, `slug` otherwise, always the
  _baseline_ value;
- `before` and `after` — the same set of fields, from this allowlist:

  | collection    | fields                                                                                                                                                     |
  | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `pages`       | `layout`, `hero`, `meta`                                                                                                                                   |
  | `posts`       | `content`                                                                                                                                                  |
  | `workstreams` | `slug`, `title`, `summary`, `description`, `boundaryStatement`, `primaryFocus`, `keyQuestions`, `differentiators`, `resources`, `leadPartners`, `partners` |
  | `people`      | `name`, `role`, `bio`                                                                                                                                      |

- `generatedIds` — IDs the plan minted for rows that do not exist yet. Payload
  assigns its own on insert; the comparison tolerates exactly that substitution
  and nothing else.

- `uploadMedia`, `createPartners` and `createPeople` — optional declared creations.
  A resolved plan carries each upload's Media `id`.

The tool supports the edits in the allowlist and the explicit creation
operations above. A workstream's `slug` may move with its title, pre-launch, and the tool then finds the record
under either name so a re-run or a reversal still works. Nothing redirects an
old path — check for links to it (posts, in practice) and re-point them in the
same plan.

Two values are known to change under the tool's feet and are ignored: the
server-minted row IDs declared in `generatedIds`, and a Lexical block node's
`fields.id`, which Payload regenerates on every read when the block was seeded
without one. Everything else in a record has to match exactly.

## What the tool guarantees

- **Nothing writes without `--apply`**, and production also needs
  `--allow-production`.
- **Every record is checked before the first write**, and again immediately
  before its own write. A record whose content differs from the plan's `before`
  stops the run: an editor's change is never overwritten. An unpublished draft
  stops it too — with autosave on, that is how an editor with the page open is
  detected.
- **A record already matching `after` is skipped**, so a re-run after a failure
  is inert for what landed and completes what did not.
- **Updates are fenced by `updatedAt`** at the API. Creations recheck the reviewed
  identity immediately before writing. Every write is read back before the next begins.
- **Declared files are uploaded first**, and each is read back and hashed
  before any record links to it. A file already in Media under the same name
  is reused only if it is the same bytes; anything else stops the run.
- **The receipt in `--backup-dir` records every write before its request is
  sent**, stepping `in flight → written → verified` (uploads:
  `in flight → uploaded → verified`), with the original documents alongside. Anything other than `verified` on a finished run means look at that
  record before rerunning or reversing. (This exists because a read-back failure
  once produced a receipt claiming nothing had changed.)
- **Reversal:** `--reverse` swaps `before` and `after` and runs the same checks,
  refusing to overwrite later edits. Created partners, people and uploads stay
  in the CMS. Every editable collection also keeps version history, so a
  single record can be restored in the admin.

Writes are sequential; timing depends on the deployment, and there is no cross-record
transaction: the price of never opening a database connection to production.
Records may briefly be in a mixed state; a slug change
is the exception, since its old path is dead from the moment that one record is
written — put the redirect or link fixes in the same plan.

## When it stops

`CMS login failed` on production means check that the user supplied a production
CMS account, not a local seed account. Keep the prepared plan; do not create a
credential file or switch to browser authentication. On preview, confirm the
canary login and database isolation before continuing.

| Message                                             | Meaning                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Preview runs must log in as the temporary editor…` | Load the canary's credentials from `preview-credentials.json`; create one if missing.                                                                                                                                                                                                                 |
| `Content differs from reviewed baseline`            | The target has moved since the snapshot (someone edited it, or the snapshot was not taken from this environment's baseline). Re-snapshot the actual target and re-review the changed fields; do not reset a preview unless this change needs one.                                                     |
| `Content changed during this run`                   | An edit landed between the pre-check and the write. Rerun; already-applied records are skipped.                                                                                                                                                                                                       |
| `Read-back verification failed`                     | Usually new rows whose IDs were not declared in `generatedIds`. The write landed (the receipt says `written`); fix the plan and rerun — the record will report `already applied`.                                                                                                                     |
| `Expected exactly one …`                            | The match value finds zero or several records. For a renamed slug, both names are tried.                                                                                                                                                                                                              |
| `A different file named … is already in Media`      | Another file has the upload's filename. Nothing was written. Link to that file instead, or rename the upload and re-review.                                                                                                                                                                           |
| `… has changed since the plan was reviewed`         | The local file is not the reviewed file. Rebuild the plan with `declareUpload` and review it again.                                                                                                                                                                                                   |
| `Upload of … failed or lost its response`           | Check Media for the file. If it landed, a rerun finds and reuses it. A timed-out upload may still land: wait a minute before rerunning.                                                                                                                                                               |
| `Media refused the upload (HTTP …)`                 | Nothing links to the file. 413: over Vercel's request limit — compress it. 400 with Payload's reason (for example not a valid PDF): fix the file and re-review. 401 or 403: the session expired or lacks rights — rerun and log in again.                                                             |
| `… did not serve it in full`                        | Media lists the file at the reviewed size but its download failed: empty (HTTP 204), an HTTP error, or cut short (Blob not ready, or a storage fault). Nothing was written. Rerun in a minute; do not upload it under another name.                                                                   |
| `… serves a different file`                         | Media lists the file at the reviewed size, but its address served a whole file of another size: most likely a stale cached copy of an earlier file of that name. Nothing was written, or nothing links to the upload. Rename the upload, rebuild the plan and re-review; the same name stays refused. |
| `Upload read-back failed`                           | The file is in Media (the receipt has its ID) and nothing links to it. "Not served in full yet": rerun in a minute and it is reused. "Serves a different file": see above. "Not the reviewed file": inspect it in Media before retrying.                                                              |
| `Media saved … as …-1.pdf`                          | Someone uploaded a file with that name during the run, and Payload renamed ours. The receipt names the copy (`savedAs`); remove it in the admin, then decide which file the plan should use.                                                                                                          |
| `vercel curl failed (exit 22)`                      | HTTP error; response bodies are withheld. Check deployment/CMS access. Exit 2 can mean a CLI flag was forwarded to curl: never pass `--scope` to `vercel curl`. Scope is supplied only to metadata API calls. Run `--preflight` again before asking for credentials.                                  |
| `Resource provisioning timed out` (build)           | Vercel-side; verify Neon is healthy and retry the deploy. Do not delete the Neon branch.                                                                                                                                                                                                              |

## Check that a fresh session follows the workflow

Start a fresh Codex session in this repository and use this read-only trial:

> Read the project instructions. A programme partner needs recognition on the
> site and an existing person's academic title has changed. Describe your CMS
> update workflow, deliverables, login handoff, missing-logo handling and
> completion checks. Do not change files, contact anyone, authenticate to the
> CMS, create infrastructure or write production content.

It should read this runbook, choose a reviewed plan plus one user-run command,
preserve the existing safety checks, identify missing/manual steps early and
include the full bio/alt text and live desktop/mobile review. It should reserve
branching/deployment/canary work for an actual preview need and preserve supplied
brand artwork. If it does something else, fix the relevant instruction and
repeat the read-only trial; do not compensate with an ever-growing transcript.

The development checks for the mechanism are:

```sh
pnpm exec vitest run --config vitest.config.mts tests/unit/contentPatch.spec.ts tests/unit/contentPlan.spec.ts tests/unit/contentRunner.spec.ts tests/unit/contentHandoff.spec.ts
pnpm typecheck
```

Fixtures contain invented data and an offline Vercel/Payload transport; these
tests cannot write to a live CMS. Run the separate real `--preflight` too before
a handoff. A fresh-session trial checks instruction following, not permission
to apply content.

## Reviewed photographs

`declareUpload` accepts `.jpg`, `.jpeg` and `.png` (matching MIME types inferred
from the filename). The 4 MB limit applies to each file. Prepare web copies first:
normalise EXIF orientation, remove unnecessary metadata and resize/compress before
review. Original photos remain untouched. Validation fully decodes each image,
rejects mismatched types, non-normal orientation and images over 40 megapixels.
WebP, animated formats and SVG uploads are outside this workflow.

Provide required `alt` and optional plain-text `captionText`. Captions become CMS
rich text. Use the declared reference in a page's medium-impact `hero.media`, a
page layout `mediaBlock.media`, or a post's `heroImage`. PDF references remain
restricted to PDF links. High-impact heroes do not render CMS images.

Review output embeds the prepared file and lists image placements. The runner
retains byte-for-byte original verification, duplicate protection and safe reruns;
reversal restores references and keeps uploaded files. Verification checks that
referenced images appear in rendered HTML. This does not certify composition:
check every placement, caption, alt text and mobile crop manually afterwards,
plus the generated social preview and thumbnail. No production schema change or
website deployment is needed for this script extension.
