# highcode-frontend

The HighCode web presence and the Stories app — upload a requirements document, get
Jira issues back under your own project key.

One repo, **two independent Cloudflare Pages projects**:

| Pages project | Serves | Build output dir | Domain |
|---|---|---|---|
| `highcode-frontend` | Marketing landing + a `userstories/` redirect stub | `site/` | `highcode.nl` |
| `highcode-stories` | The Stories app | `highcode-stories/` | `stories.highcode.nl` |

## Stack

- Framework: **none** — static HTML + vanilla JS, no build step, no `package.json`
- UI: hand-written CSS ("softlight" theme)
- Auth: Cloudflare Access (Zero Trust, email OTP) + a D1 user/role table
- Backend: Cloudflare Pages Functions
- DB: Cloudflare D1 (`stories-users`)
- Deploy: Cloudflare Pages, single environment

## Run locally

Nothing to install. The Stories app needs wrangler for its Functions and D1 binding —
a plain static server won't do. From `highcode-stories/`:

```
# first time only — seed the local D1
npx wrangler d1 execute stories-users --local --file=../highcode-stories-db/0001_init.sql
npx wrangler d1 execute stories-users --local --file=../highcode-stories-db/0002_seed_admin.sql

npx wrangler pages dev --port 8788 \
  --d1 DB=00000000-0000-0000-0000-000000000001 \
  --binding STORIES_SHARED_SECRET=devsecret \
  --binding DEV_BYPASS_EMAIL=roshan.ragunath@fizor.com
```

Open http://localhost:8788. `DEV_BYPASS_EMAIL` signs you in as that address without
Access — **local only, never set it in the dashboard.**

For the marketing root, `npx wrangler pages dev site` from the repo root is enough.

A local `highcode-stories/wrangler.toml` supplies the D1 binding for dev. It is
git-ignored on purpose and must never be committed.

## Env vars

No `.env.example` — production values live in the Cloudflare Pages dashboard
(Settings → Variables and Secrets); local ones are the `--binding` flags above.

- `STORIES_SHARED_SECRET` — secret; sent as `x-stories-secret` to the n8n webhooks
- `N8N_BASE_URL` — optional; defaults to `https://n8n.roshanragunath.com/webhook`
- `ACCESS_TEAM_DOMAIN` — e.g. `highcode.cloudflareaccess.com`
- `ACCESS_AUD` — the Access application's AUD tag

## Build

None. Files are served as authored.

## Deploy

Cloudflare Pages, on push to `main`. Both Pages projects build from the same push.
Single environment — no Dev/Test promotion street.

## Owning org

**Mixed — ask before anything org-scoped.** The GitHub remote is personal
(`RoshanRagunath/highcode-frontend`) but the Access policy admits `@fizor.com` users.

## Docs

- [CLAUDE.md](CLAUDE.md) — full context: auth model, quirks, architecture notes
- [highcode-stories/README.md](highcode-stories/README.md) — routes, Cloudflare
  one-time setup, local dev detail
- [userstories/README.md](userstories/README.md) — **stale.** Describes a drop-in
  bundle that has since moved to its own Pages project. `site/userstories/index.html` is
  now just a redirect stub pointing at `stories.highcode.nl`.

## Links

- GitHub: https://github.com/RoshanRagunath/highcode-frontend
- Production: https://highcode.nl · https://stories.highcode.nl
- Preview deploys: per-branch Cloudflare Pages previews
