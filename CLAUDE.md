# highcode-frontend

> Per-app Claude Code context.

## Purpose

The HighCode web presence, plus the **Stories** app that sits behind it. One repo,
**two independent Cloudflare Pages projects**:

| Pages project | Serves | Build output dir | Domain |
|---|---|---|---|
| `highcode-frontend` | Marketing landing + a `userstories/` redirect stub | `site/` | `highcode.nl` |
| `highcode-stories` | The Stories app — upload, history, account, admin | `highcode-stories/` | `stories.highcode.nl` |

Stories lets a signed-in user upload a requirements document (PDF / Markdown / DOCX),
which is proxied to an n8n workflow that turns it into Jira issues under that user's
own Jira project key. History, per-user key management and an admin user table sit
around it.

## The root site is generated

Only the folder `site/` is served on highcode.nl (since 2026-12-27). Before that the whole repo was
public, including this file. Keep notes, SQL and source out of `site/`. The Functions stay in
`functions/` at the repo root: Pages reads them from there and does not serve them as files.

In `site/`, `index.html`, `en/index.html`, `assets/` and `_headers`
are the new highcode.nl: Dutch at `/`, English at `/en/`. Don't edit them by hand. Their source is
the final design in the `web-development` project, folder `highcode-2026`. To update them, run
`node make-live.cjs <path to this repo>/site` from inside that folder. The design rules are in
`DESIGN.md` there. Owner of the site: personal (Roshan, 2026-12-27).

### Contact form

The form in the contact block posts to `/api/contact`, which is `functions/api/contact.js` (written
by hand, not generated). Pages Functions have no `send_email` binding, so it calls the Cloudflare
Email Sending REST API. Email Sending is enabled on highcode.nl (checked 2026-12-27). The form markup,
style and script are in `make-live.cjs`. The texts the server sends back are in `contact.js`.

It needs these on the Pages project `highcode-frontend` (not on `highcode-stories`). Until they are
set, the form answers "sending failed" and points to hello@highcode.nl:

| Var | Kind | Purpose |
|---|---|---|
| `CF_ACCOUNT_ID` | plaintext | The Cloudflare account id |
| `EMAIL_API_TOKEN` | secret | API token with the permission "Email Sending Write" |
| `CONTACT_TO` | plaintext | The inbox that receives the messages |
| `CONTACT_FROM` | plaintext, optional | Sender, defaults to `website@highcode.nl` |

Spam protection is a hidden field and a same-origin check. There is no Turnstile and no rate limit.
Test locally with `npx wrangler@4.153.0 pages dev site --port 8790` from the repo root. A real send has
not been tested yet (2026-12-27): only against a stubbed API.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **None** — static HTML + vanilla JS, no build step | Predates this workspace; small surface, no framework earns its keep |
| UI | Hand-written CSS (`highcode-stories/app/styles.css`, "softlight" theme) | — |
| Auth | **Cloudflare Access** (Zero Trust, email OTP) at the edge + a D1 user/role table | No passwords stored; identity is Cloudflare's problem |
| Backend | Cloudflare Pages Functions (`highcode-stories/functions/`) | Same-origin proxy so the n8n shared secret never reaches the browser |
| DB | Cloudflare **D1** — `stories-users`, schema in `highcode-stories-db/` | Only needs an email → {name, jira_key, role} mapping |
| AI | None in-app — the LLM work happens in n8n | — |
| Deploy | Cloudflare Pages, **single environment** (no DTAP) | Pre-existing app; workspace rule is DTAP for new apps only |

No `package.json` anywhere in this repo — there is nothing to install and nothing to
build. Everything is served as-is.

## Owning org

**Mixed — confirm before doing anything org-scoped.**

- GitHub remote is **personal**: `RoshanRagunath/highcode-frontend`
- The Access policy admits **`@fizor.com`** emails, and the audience is Fizor's

So the code sits in a personal account while the users are Fizor's. Don't assume
either way when creating Cloudflare resources, adding collaborators, or moving the
remote — ask.

## Auth model

Two independent layers; both must pass.

1. **Cloudflare Access** gates `/app*`, `/history*`, `/admin*`, `/account*` and
   `/api*` at the edge. Email one-time PIN; policy restricts the allowed domain.
2. **`functions/_middleware.js`** re-verifies the `Cf-Access-Jwt-Assertion` JWT
   against the team's public keys (helpers in `functions/_lib/access.js`), then looks
   the email up in D1 and injects the user's `jira_key` **server-side** into the n8n
   proxy calls.

A client can never choose its own project key — that's the whole point of the proxy.
A user who passes Access but isn't in the D1 table can sign in but sees "no project
assigned" until an admin adds them at `/admin`.

## Run locally

`serve.mjs`-style static serving is not enough — Functions and the D1 binding need
wrangler. From `highcode-stories/`:

```
# first time only — seed the local D1
npx wrangler d1 execute stories-users --local --file=../highcode-stories-db/0001_init.sql
npx wrangler d1 execute stories-users --local --file=../highcode-stories-db/0002_seed_admin.sql

npx wrangler pages dev --port 8788 \
  --d1 DB=00000000-0000-0000-0000-000000000001 \
  --binding STORIES_SHARED_SECRET=devsecret \
  --binding DEV_BYPASS_EMAIL=roshan.ragunath@fizor.com
```

`DEV_BYPASS_EMAIL` skips Access JWT verification for localhost and signs you in as
that address — change it to test other roles or an unmapped user.

The root Pages project is plain static files; `npx wrangler pages dev site` from the
repo root is enough for that one.

## Env vars

There is **no `.env.example`** and there should not be one — production values live in
the Cloudflare Pages dashboard (Settings → Variables and Secrets), and local values
are passed as `--binding` flags above.

| Var | Where | Purpose |
|---|---|---|
| `STORIES_SHARED_SECRET` | Pages secret | `x-stories-secret` header on the n8n webhooks |
| `N8N_BASE_URL` | Pages plaintext, optional | Defaults to `https://n8n.roshanragunath.com/webhook` |
| `ACCESS_TEAM_DOMAIN` | Pages plaintext | e.g. `highcode.cloudflareaccess.com` |
| `ACCESS_AUD` | Pages plaintext | The Access application's AUD tag |
| `DEV_BYPASS_EMAIL` | **local only** | Never set this in the dashboard — it disables auth |

## Deploy

- **Production:** `https://stories.highcode.nl` (Stories) · `https://highcode.nl` (root)
- **Method:** Cloudflare Pages, deployed on push to `main`
- **Single environment.** No Development/Test street, no `dtap.json`, no
  `/api/health`. Per the workspace rule, DTAP applies to new apps only — do not
  retrofit it here without deciding that deliberately.

## Constraints / quirks

- **`highcode-stories/wrangler.toml` is git-ignored and must stay that way.** It
  exists only so `wrangler pages dev` and `wrangler d1 execute --local` work on this
  machine; production bindings come from the dashboard. If it ever reaches Pages CI
  it will fight the dashboard config.
- **`DEV_BYPASS_EMAIL` in production disables authentication entirely.** Local only.
- **The n8n workflows are a hard dependency** — ingest `FHYAkLWKjVIxEIfC`, history
  `j7EWFU8yErBdG63S`, DataTable `stories_upload_history`. Changing the request
  contract here means changing them too. See the `n8n-agent-builder/` workspace.
- **DOCX is converted in the browser** via mammoth.js before upload, then handled as
  markdown server-side. PDF and Markdown go up raw. 10 MB cap, enforced client-side
  only — the Function does not re-check it.
- **`userstories/` is a redirect stub, not a live app.** `site/userstories/index.html` is a
  33-line page that forwards to `https://stories.highcode.nl/` via meta-refresh,
  canonical link and `location.replace`. Stories was migrated out of
  `highcode.nl/userstories` into its own Pages project; the stub preserves the old
  URL. Nothing is broken.

  Its `functions/userstories/api/` directories are empty and `app.js` / `styles.css`
  are gone — correctly, since the code moved. **But
  [userstories/README.md](userstories/README.md) was never updated** and still
  describes the old drop-in bundle as if it were live, listing files that no longer
  exist. That doc is the only stale thing here; read the stub, not the README.
- **Two Pages projects, one repo** — a push to `main` triggers both. A change to the
  repo root does not affect Stories and vice versa, but the builds are not isolated.

## Architecture notes

- The Functions layer exists purely as a **credential firewall**: the browser talks
  only to same-origin `/api/*`, and the Function attaches `x-stories-secret`,
  `x-project-key` and `x-user-email` before forwarding to n8n. Never add a path that
  lets the client supply `x-project-key` itself.
- `user-nav.js` is the shared signed-in nav strip and fetches `/api/me` on every
  page. `styles.css` under `app/` is shared across app/history/account/admin.
- The D1 schema is deliberately tiny — email, name, jira_key, role. It is a mapping
  table, not a user store; Access owns identity.

## Workflow

- Branch from `main`; Pages builds previews per branch.
- No lint or build step to run — verify by booting `wrangler pages dev` and clicking
  through `/app`, `/history`, `/account`, `/admin`.
- Never commit `highcode-stories/wrangler.toml`.
- For new features, follow the quality bar in the workspace `CLAUDE.md` two levels up.
