# Two-way sync between ncatlab.org and the new site — implementation plan

Status: research done 2026-11-30. Two-way sync without nLab changes built and tested locally 2026-12-09 (section 0). Terms agreed with the nLab team 2026-12 (section 0.1).
Branch: `backend/nlab-sync` in this repo. Changes to the nLab's own code are kept as patches in `~/nlab-local/patches/` (local only — they go to the nLab team as a pull request, never pushed to their repo directly).

The goal: the same content on both sites, people can publish on either, ncatlab.org stays the source of truth and its history the single record of every edit.

---

## 0. Working today, with no change to the nLab's code (built 2026-12-09)

Both sites run side by side. ncatlab.org stays the source of truth; the new site uses only what any browser
can use on ncatlab.org, so nothing on the nLab side needs to be installed, reviewed or changed.

**ncatlab.org → new site** (`supabase/sync.sql`):
- `functions/nlab-live-sync`, **every minute**: reads the nLab's Atom feed `/nlab/atom_with_headlines` (the 15
  most recently changed pages; about 8 KB, cached by the nLab and cleared on every save) and fetches
  `/nlab/source/<page>` for each page newer than the copy here. Edits arrive within about a minute.
- `functions/nlab-mirror-sync`, every 15 minutes: the public mirror `ncatlab/nlab-content`, the safety net
  (page ids, renames, deletions, anything the live sync missed). The mirror runs **about 5 hours** behind
  ncatlab.org (revision 237198, saved 12:50:32 UTC, committed 17:50 UTC; the nLab's clock is UTC, so the
  mirror's "Update date" is right). Its `content.md` is identical to the live source (up to line endings).
- Each page keeps `nlab_revised_at`, the nLab time of the version held; the mirror never replaces a newer
  version, and a rename the live sync saw first keeps its newer text when the mirror attaches the page id.
- Tested locally: a fresh edit is picked up with its exact time, an unchanged run changes nothing, the mirror
  guard refuses older versions and accepts newer ones. A normal run takes about 20 s (embeddings are capped
  at 35 s per run; leftovers are embedded by the mirror sync).

**new site → ncatlab.org** (`supabase/publish.sql`, `functions/nlab-publish`, `functions/_shared/nlab-web.js`):
a signed-in user publishes an edit to an nLab page; the function saves it through the nLab's own edit form,
exactly as a browser would:

1. reads the page (`/nlab/source/<name>`) and compares `sha256(name, content)` with the text the author
   started from: different → **409**, with the current text (the editor makes it the new base and shows the diff);
2. opens the edit form, which takes the nLab's 30-minute lock in the author's name: someone else holds it → **423**;
3. checks the page again, now under the lock;
4. posts the form (`/nlab/save/<name>`): the nLab's spam checks, renderer check, rename rules, history,
   merged continuous edits and nForum announcement all apply. A refusal comes back as **422** with the nLab's
   own message; the lock is released;
5. reads the stored page back and copies it into the site's database at once (`apply_nlab_publish`); the page
   stays `origin = 'mirror'`, so the mirror sync keeps owning it.

Authors appear in the nLab history as `"<display name> (via nlab-redesign)"` (never part of an email address; a
display name is required). Every attempt is logged in `nlab_publish_log`; a retry with the same `request_id`
is never saved twice, and a retry after a lost answer finds its text already there and reports it saved.
Rate limit: 20 edits per user per hour.

Tested against the local nLab (`~/nlab-local`, mock dump), all passing:
- `node scripts/nlab-bridge-test.mjs`: edit, merged follow-up edit, conflict, lock, spam refusal (nothing
  changed, page left unlocked), new page and rename with and without an nForum announcement, retry of a create;
- `node scripts/nlab-publish-e2e.mjs`: the same through a local Supabase and the Edge Function, with a real
  signed-in user.

Locally, pages that show uploaded files (`imagefromfile`) are refused by the nLab's renderer check, because
the dump has no `webs/` folder; on ncatlab.org they have their files.

**Switched off until you decide.** The function does nothing unless the secret `NLAB_URL` is set, and the
editor shows the button only in a build with `VITE_NLAB_PUBLISH=1`. To turn it on:
1. run `supabase/publish.sql` in the SQL editor (after `sync.sql`);
2. `npx supabase functions deploy nlab-publish`;
3. set the secret `NLAB_URL=https://ncatlab.org`: **only with the nLab team's agreement**, since the edits
   then really go into the nLab (Urs asked for exactly this arrangement; tell Christian before switching on);
4. build with `VITE_NLAB_PUBLISH=1`.

Only pages whose name starts with "Sandbox" are accepted, whatever the build says (section 0.1).
Switching off: remove the secret (the function answers 503 and the editor falls back to suggestions).

### 0.1 Agreed with the nLab team (December 2026)

| Agreed | Where it is |
|---|---|
| Reading the Atom feed once a minute is fine, with the User-Agent `nlab-new-site-sync` | `functions/nlab-live-sync`, `functions/nlab-publish` |
| Publishing only to pages whose name starts with "Sandbox" | `isSandboxPage` in `functions/_shared/nlab-web.js`. Checked on the server against the page's real name on the nLab and any new name (403 `sandbox-only`); the editor offers *Publish* on those pages only |
| A more telling author name than "new site" | `(via nlab-redesign)`; the site's full address does not fit the nLab's 60-character author column. The secret `NLAB_AUTHOR_SUFFIX` changes it |
| The spam detector may ignore a suffix `(via …)` | patch `~/nlab-local/patches/`, not yet proposed to the nLab |
| A hash of the page's state in the edit form, as a starting point | patch `~/nlab-local/patches/`, not yet proposed to the nLab |

Still open: whether the rest of the nLab team also agrees to switching on publishing for sandbox pages.

What the nLab-side patch (sections 2–3 below) would still add, once the nLab team wants it: changes within
seconds instead of the mirror's 15 minutes; a lock check and save inside one database transaction (today a
save by someone who ignores the lock could still land in the second between steps 3 and 4); revision ids and
`source = external` in the nLab's own tables; signed requests instead of the public form.

---

## 1. What the research found

### 1.1 The nLab software

| | |
|---|---|
| Stack | Instiki on **Rails 2.3.18** (vendored in `vendor/rails`), Ruby 2.4–3.1, MariaDB, plus Python 3 helper scripts called from Ruby |
| Tables that matter | `pages (id, web_id, name, locked_by, locked_at, created_at, updated_at)`, `revisions (id, page_id, web_id, content, author, ip, revised_at, created_at, updated_at)` |
| Webs | several (`webs` table); the nLab is web id 1, CatLab 23, HoTT 39 |
| Users | **no accounts**: the author is a free-text name (remembered in a cookie) plus the IP address. nForum accounts are separate (`mathforge_user`) |
| CSRF protection | none; `save` only requires POST |
| Caching | Rails action caches, expired by `RevisionSweeper` (`app/controllers/revision_sweeper.rb`) when a `Revision` or `Page` is saved |
| Background jobs | file-based queue `script/src/sequential_queue/sequential_queue.py`, already used by the renderer. It runs command-line jobs, or HTTP jobs (`execution_url`, `execution_method`, `execution_json`, without custom headers). It does not appear to retry failed jobs |

**The save path** (`WikiController#save`, `app/controllers/wiki_controller.rb:284`) does, in order:

1. Spam checks:
   - a hidden `see_if_human` honeypot field;
   - regex patterns from `config/spam_patterns.txt`;
   - `script/src/spam_detector/spam_detector.py` (not run on the Sandbox page).
2. Unlocks the page (`@page.unlock`), **without checking who holds the lock**.
3. Rename rules:
   - no `¤` in the name;
   - the new name must not already exist;
   - on the nLab web, a rename must come with an nForum announcement.
4. `Wiki#revise_page` → `Page#revise` (`app/models/page.rb`):
   - rejects saves that don't change anything;
   - runs `renderer.py <id> -o -c` to check that the page renders, and rejects the save on failure;
   - **merges continuous edits**: if the previous revision has the same author name and is less than 30 minutes old (`LOCKING_PERIOD`), the current revision is updated in place, so the revision id stays the same while `content`, `revised_at` and `updated_at` change;
   - saves, then re-renders affected pages asynchronously through the queue.
5. For webs 1 and 23, runs `generate_nforum_post_from_nlab_edit.py`, which writes the announcement into the nForum. A new page on the nLab web must come with an announcement.

**Locking** (`Page#lock`, `#locked?`):
- it is taken when the edit form opens, lasts 30 minutes and can be broken with `break_lock`;
- `save` never checks it, so today two editors can overwrite each other. The API will be **stricter** than the web form.

**The spam detector depends on the author**:
- its threshold is the allowed difference between the old and new content;
- an author with no matching nForum user gets 0.4 for an edit and 0.6 for a rename;
- an author with one gets 0.2 or 0.4, lowered further by how many pages they have edited (up to 25);
- an author like "Jane Doe (via nlab-redesign)" matches no nForum user, so their edits get the strict thresholds (the patch in section 0.1 changes that).

**Rails 2.3 has no `after_commit`.** The change notice must be queued after `revise_page` / `write_page` return, when the change is already committed (`save` doesn't wrap them in an outer transaction).

### 1.2 The GitHub mirror (`ncatlab/nlab-content`)

- There is **one commit per revision**, pushed by a job every 15 minutes (at :05, :20, :35 and :50). The message has a fixed form:
  ```
  Revision ID: 237070
  Update date: 2026-11-30 01:13:11+00:00
  Page name: John Power
  ```
- Each commit changes `pages/…/<page id>/content.md` (and `name` on renames). The last folder is the nLab page id, which I checked with `https://ncatlab.org/nlab/show_by_id/10000` → `Fields medal`.
- Every "Update date" is about 5 hours before its commit time. Settled 2026-12-09: the nLab's clock is UTC (its Atom feed gives the same times with `Z`), so the mirror really lags about 5 hours (see section 0).

### 1.3 Our side today

- `public.pages` is keyed by `lower(name)`.
- `mirror_dir` already holds the mirror path, so **the nLab page id of all ~20,000 pages can be filled in today** from its last segment.
- `origin` is `mirror` or `site`, and `save_page` writes `site` pages straight into our database.

---

## 2. Design decisions

1. **Identity by id.** Every message and endpoint uses the nLab `page_id`; names are informational only, so renames are safe.

2. **State hash** (Christian's suggestion): `state_hash = sha256(page_id ‖ name ‖ revision_id ‖ revised_at ‖ content)`, computed by the nLab.
   - `revised_at` changes when continuous edits are merged, so merged edits are detected even though the revision id doesn't change.
   - We only compare hashes and never compute them, so the nLab team chooses the exact serialization.

3. **Optimistic concurrency.** `POST /api/save` takes `base_hash`.
   - The check runs inside a transaction with `SELECT … FOR UPDATE` on the `pages` row.
   - A mismatch returns `409` with the current state, and the new site shows a merge view.

4. **One save path.** Extract the body of `WikiController#save` into a small service object, `PageSaver`, used by both the web form and the API. Spam rules, the rename rules, the renderer check and the nForum announcement then behave the same everywhere, with no duplicated logic.

5. **Locks.**
   - Phase 1: the API refuses with `423`, saying who holds the lock and until when, while someone else holds a non-expired lock.
   - Phase 2, optional: `POST /api/lock` and `/api/unlock`, with the lock released on save, as in the web form.

6. **Source of each revision.** Add `revisions.source` (`internal` | `external`, default `internal`) and `revisions.external_user` (the new site's user id, nullable).
   - Proposal: never merge continuous edits across sources (`continous_revision?` also requires the same `source`), so the column is never ambiguous.

7. **Authors.** External edits are recorded as `"<name> (via nlab-redesign)"`. How the spam detector treats them is the nLab team's decision. Options:
   - (a) treat them like any author without an nForum account (strict);
   - (b) trust accounts the new site has verified, via a flag in the signed request;
   - (c) let people link their nForum name on the new site, and send that name.

8. **nForum announcements.** The API takes an `announcement` field with the same rules as the form: it is required for new pages and renames on the nLab web, and posted through the same script.

9. **Authentication.**
   - HMAC-SHA256 over `timestamp + "." + raw body`, with one key per direction. Keys live in `config/environment_variables.rb` (not in git) and in Supabase secrets.
   - Requests whose timestamp is more than 5 minutes off are rejected.
   - `request_id` is stored in a small `api_requests` table (unique), so a retried save is answered with the original result instead of being applied twice.

10. **Change notice.**
    - After a successful save, `PageSaver` queues a **command-line** job running `script/src/notify_new_site/notify_new_site.py`. That script signs the message (HTTP jobs can't set headers) and retries with backoff.
    - Lost notices are caught by the mirror poller and by the nightly reconciliation.

11. **Writes on our side.** Once `/api/save` is live, nLab pages change in our database only through the sync. Users' edits to them go through the nLab. Drafts, sandboxes and private pages stay local.

---

## 3. nLab side: the patch (for the nLab team to review)

Routes go in `config/routes.rb`, **before** the generic `:web/:action/:id` route. Action caching must be off for the API controller.

| Endpoint | Purpose | Notes |
|---|---|---|
| `GET /:web/api/page/:page_id` | current state | `{page_id, name, revision_id, revised_at, state_hash, content, locked_by, locked_until}` |
| `GET /:web/api/page?name=…` | look up by name | same reply |
| `GET /:web/api/changes?since=<time>&limit=500` | catch-up after outages | ordered by `revisions.updated_at`, which also changes on merged edits; uses the existing index `(web_id, updated_at, id, page_id)` |
| `POST /:web/api/save` | save from the new site | body `{page_id \| name (new page), content, base_hash, author, external_user, summary, announcement, new_name?, request_id}`; replies `200 {revision_id, state_hash}` · `409 {state}` · `423 {locked_by, locked_until}` · `422 {error}` · `403` · `429` |
| `POST /:web/api/lock`, `/unlock` | phase 2 | optional |

Work items:
1. Migration: `revisions.source`, `revisions.external_user`, and the `api_requests` table. Update `schema.sql` too.
2. `app/models/page_saver.rb`: the logic moved out of `WikiController#save`, with `WikiController#save` changed to call it. This must make **no change in behaviour** for the web form.
3. `app/controllers/api_controller.rb`: signature check, JSON in and out, the endpoints above.
4. `Page#state_hash`, and the `continous_revision?` source check.
5. `script/src/notify_new_site/notify_new_site.py`, queued by `PageSaver`.
6. Tests with `test-unit`:
   - the form still works;
   - the API saves;
   - 409 on a stale hash, including after a merged edit;
   - 423 on a lock;
   - an idempotent retry;
   - a bad signature;
   - the rename rules.

## 4. Our side: Supabase

| Step | What |
|---|---|
| Schema | Columns on `pages`: `nlab_page_id int unique`, `nlab_revision_id`, `nlab_state_hash`, `nlab_synced_at`, all filled in from `mirror_dir`. Plus `sync_state (key, value)` for cursors, and `outbox` for edits waiting to go to the nLab: `id, user, nlab_page_id, base_hash, content, announcement, request_id, status, attempts, last_error, result_revision` |
| `nlab-mirror-sync` (works **now**, with no nLab changes) | Edge Function run every 15 min by `pg_cron` + `pg_net`. Lists commits since the cursor with the GitHub API (using a GitHub token from secrets: 5,000 requests per hour), fetches the changed `content.md` / `name`, upserts by `nlab_page_id`, refreshes links, summary and kind, and re-embeds. Handles renames and deletions |
| `nlab-sync` (when the notice exists) | Checks the signature and the timestamp window. Ignores hashes it already has. Fetches with `GET /api/page/:id` and upserts the same way |
| `nlab-publish` (when `/api/save` exists) | Signed-in user → row in `outbox` → `POST /api/save`. The result is written back to the row, and the page follows it live through Supabase Realtime. On a network error or 429, retries with backoff using the same `request_id` |
| Nightly reconciliation | Compares `nlab_state_hash` with `/api/changes`, or with the mirror tree, and re-fetches anything that differs |
| Summary and kind outside the build | Move the parts of `scripts/snapshot.mjs` that compute summary, kind and links into a shared module the Edge Function can import |

Frontend work (can start now, on test data):
- a merge view for 409;
- a banner for 423 ("being edited on ncatlab.org by X");
- publish states (sending, saved, conflict, rejected, retrying);
- an announcement field, required for new pages and renames, as on the nLab.

## 5. Local development

- **nLab:** run it in Docker (Ruby 3.1 image, MariaDB, Python 3 with `lxml mysqlclient mistletoe requests`, itex2MML built from source, maruku, pdflatex for diagrams), following `INSTALL.md`. Load the mock dump from the nLab team.
  - Keep the dump outside both repositories, and never share or commit it or its password.
  - Note: `INSTALL.md` was checked against the `setup-documented` branch, and `master` is 17 commits ahead.
- **Supabase:** run it locally with the `supabase` CLI, so the Edge Functions and `pg_cron` can be tested without touching the live project.
- **End to end:** the local nLab sends notices to the local `nlab-sync`, and the local `nlab-publish` calls the local nLab. Test:
  - an edit on each side;
  - a merged edit;
  - a conflict;
  - a lock;
  - a rename;
  - a new page with an announcement;
  - a spam rejection;
  - an outage and catch-up.

## 6. Milestones

| # | Milestone | Needs the nLab team? | Rough effort |
|---|---|---|---|
| M0 | Branches, research, this plan | no | done |
| M1 | Fill in page ids, `nlab-mirror-sync` live: the new site follows ncatlab.org with the mirror's delay | no | 2–3 evenings |
| M2 | Local nLab running in Docker with the dump (`~/nlab-local`, outside both repos) | no | done 2026-12-09 |
| M3 | nLab patch (PageSaver, ApiController, migration, notifier, tests), sent for review | review | 1–2 weeks of evenings |
| M4 | `nlab-sync`, `nlab-publish`, outbox, merge view and publish states | no | about a week |
| M5 | Rollout: notice + page fetch on production (read-only for us) → `/api/save` on a test web or Sandbox → everything | yes | depends on their review |

## 7. Questions for the nLab team

1. ~~Is the mirror's "Update date" really UTC?~~ Yes (checked 2026-12-09): the mirror lags about 5 hours.
2. How should the spam detector treat external authors (§2.7)?
3. Should external edits create nForum posts like internal ones? (We propose yes.)
4. Do they agree to never merging continuous edits across sources?
5. The exact `state_hash` serialization.
6. Is there a staging server or a test web for the rollout?
7. Should the API be limited to the new site's IP address, and what rate limit?
8. Which branch should the patch target: `master` or `setup-documented`?
