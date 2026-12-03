# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What Castor is

A Kanban task manager and workflow orchestrator for automation pipelines. Cards are either
**manual** (a person does them) or **command** (an agent runs them). Dragging a command
card into the project's *active* column enqueues a Job; the dispatcher sends it to a
connected agent, which runs it in a container (or host shell) and streams output back into
the card. `docs/ARCHITECTURE.md` has the data model, event names, and the agent wire
protocol; keep it in sync when you change any of those.

`reference/` holds the *old* Castor repos. They are gitignored and are inspiration only:
do not copy code from them.

## Commands

One virtualenv at the repo root serves both Python packages. `node` 22+ for `web/`.

```bash
python3 -m venv .venv && .venv/bin/pip install -e "./server[dev]" -e "./agent[dev]"
(cd web && npm install)
```

Run the three processes (API first; the agent and the Vite proxy both target `:8000`):

```bash
.venv/bin/castor-server                        # API + WS on :8000, SQLite in ./data
cd web && npm run dev                          # UI on :5173, proxies /api and /ws
.venv/bin/castor-agent --secret change-me-agent-secret --name dev-agent --tags lab
```

`.claude/launch.json` defines `api` and `web` for the desktop app's preview server.
Default login is `admin` / `castor` (from `CASTOR_ADMIN_*`, created on first start).

Tests, lint, type-check, build:

```bash
.venv/bin/python -m pytest server/tests                       # all server tests
.venv/bin/python -m pytest agent/tests                        # agent tests
.venv/bin/python -m pytest server/tests/test_flow.py -k job   # one test by name
.venv/bin/ruff check server/castor_server agent/castor_agent
cd web && npm run check                                       # svelte-check
cd web && npm run build                                       # adapter-node build
```

Migrations live in `server/castor_server/migrations/` (inside the package so they ship in
the Docker image). The server applies them on startup (`CASTOR_AUTO_MIGRATE`, default on);
a database created before Alembic was used is stamped at the baseline revision first
(`db.run_migrations`). Create a migration from `server/` against an up-to-date DB:

```bash
cd server && ../.venv/bin/python -m alembic revision --autogenerate -m "..."
cd server && ../.venv/bin/python -m alembic upgrade head      # CASTOR_DATABASE_URL picks the DB
```

`env.py` renders `UTCDateTime` columns as `sa.DateTime(timezone=True)` so migrations don't
import app code; check generated files anyway. New JSON columns come out as
`postgresql.JSONB(astext_type=Text())` with `Text` unimported; write them as
`sa.JSON().with_variant(postgresql.JSONB(), 'postgresql')` to match `models.JSONType`. On SQLite, migrations run without foreign-key
enforcement on purpose (batch table rebuilds would cascade-delete child rows); the app's own
connections turn it on.

Regenerate the default Material 3 palette: `cd web && node scripts/gen-tokens.mjs '#4f5bd5'`
writes `src/lib/m3/tokens.css` (committed, do not hand-edit).
App icons for installing Castor (the manifest is `routes/manifest.webmanifest/+server.ts`, always Castor's own, whatever the branding) come from `static/favicon.svg`:
`cd web && sh scripts/gen-icons.sh` writes `static/icons/` (192/512, a maskable 512, Apple's 180; needs ImageMagick 7).

README images (`.github/assets/*.svg`, each in dark and `-light`) are generated with fontTools
in the app's look (colours from `tokens.css`, Roboto Flex/Mono and Material Symbols, cached in
`.github/assets/.cache/`): `python3 .github/assets/build_assets.py`. Only the footer needs the
AstraLabs brand repo (`../astralabs_design`). Don't hand-edit the SVGs; change the script and
regenerate.
README screenshots (`.github/assets/screenshots/*.png`) come from a seeded throwaway demo
instance (`seed_demo.py`, `capture.py`); the steps are in that folder's README.

Releases: `scripts/release.sh X.Y.Z` sets the version in `server/pyproject.toml`, `agent/pyproject.toml` and
`web/package.json` (+ lock), commits and tags `vX.Y.Z`; pushing the tag runs `.github/workflows/ci.yml`: tests, then
`emilyastranova/castor` (the server), `castor-web` and `castor-agent` on Docker Hub (X.Y.Z, X.Y, latest; amd64 and arm64) and a GitHub Release
with generated notes. Pushes to main publish `edge`; pushes and PRs that only change docs, Markdown or README assets skip CI
(`paths-ignore`; tags always run). It needs the secrets `DOCKERHUB_USERNAME`/`DOCKERHUB_TOKEN`.
The server image builds from the repository root (`.dockerignore` lets in only `server/`, the built-in library and
`docs/PLAYBOOK_SPEC.md`, which the AI reads (`CASTOR_DOCS_DIR`); it carries them at `/app/library`; `compose.dev.yaml` mounts the checkout's over it); the server reports its version (package metadata) at `/api/health`.
The web image builds and installs its packages on `$BUILDPLATFORM` (plain JS, no native modules), so its arm64
image needs no emulation; keep its runtime dependencies free of native modules or move that back.

Full stack from this checkout: `cp .env.example .env && docker compose -f compose.yaml -f compose.dev.yaml up -d --build`
(or `COMPOSE_FILE=compose.yaml:compose.dev.yaml` in `.env`). `compose.yaml` alone runs the published images and needs no
other file (the proxy's Caddyfile is inline; releases attach it with `env.example`). Also works with
`podman compose` if a compose provider is installed. The Postgres path has not been
exercised on the original dev machine; SQLite is what the tests and dev loop use.

## Architecture

### Server (`server/castor_server`)

- `models.py` is the schema. All timestamps use `UTCDateTime` so SQLite returns
  tz-aware values; all JSON columns use `JSONType`. IDs are UUIDs.
- `services.py` holds domain operations shared by the REST routers, the gateway and the
  dispatcher: `enqueue_job`, `move_task` (the enqueue-on-active-column rule lives here),
  `record_activity`, and the `task_out`/`publish_task` serialisers that attach
  `latest_job` and comment/attachment counts. Add new domain rules here, not in routers.
- `events.py` is an in-process bus. Every mutation publishes a named event
  (`task.moved`, `job.log`, `agent.updated`, ...) with `project_id`; `ws/ui.py` fans these
  out to every authenticated browser. The UI relies on these events to stay in sync, so a
  new mutation path must publish or the board goes stale.
- `orchestrator/gateway.py` owns agent connections (`AgentConnection` registry keyed by
  agent id) and the agent protocol handlers. It opens its own `SessionLocal()` sessions
  because it runs outside request scope. `_unregister` is wrapped in `asyncio.shield`
  because the test client cancels handlers mid-cleanup.
- `orchestrator/dispatcher.py` runs `pump()` on wake (new job, agent change, job finish)
  and every `CASTOR_DISPATCH_INTERVAL` seconds. Matching rule is in `agent_matches`:
  free slot, required runtime (image → needs podman/docker), optional `agent_id` or
  `tags` selector; and `project_allowed` (an agent's `project_ids`, null = any project, `[]` = none; set by admins or
  its enrollment token, never by the agent) wherever an agent is chosen; `agent_people.allowed` (an agent's `people`,
  `{users, groups}`, null = everyone, admins always) beside it, judged for `jobs.run_as` (the starter, else the run's
  starter, else the card's maker; web `agentSelector.usableBy`, `/auth/me` `group_ids`). `{tags, all: true}` fans a card out to every connected agent with the tags
  (`services.enqueue_job`: one job each, a `batch_id`, `target_agent_id`), and a playbook run
  to one run per agent; step cards never fan out.
- Command library: `command_spec.py` (YAML format → `CommandSpec`), `command_render.py`
  (fills `{{ arg }}` placeholders; **every value goes through `shlex.quote`**, never plain
  string substitution), `command_library.py` (built-in sync from `CASTOR_COMMANDS_DIR` at
  startup, `apply_to_task`). A card with `command_ref` has its `command` rendered by the
  server; a raw `command`/`image` edit (the card dialog's Command field, the AI resolver's
  fixes) stays as a one-off change until the arguments change and it's rendered again;
  detaching (`command_ref: null`) keeps the command as plain shell.
- Artifacts: the dispatcher issues a one-off upload token per job (`artifacts.py`, only the
  SHA-256 is stored) and sends it with the paths to collect in `job.run`; the agent uploads
  to `POST /api/jobs/{id}/artifacts`, which creates `kind = artifact` attachments.
- Services (jobs that run until stopped: listeners, relays, captures, log tails): `service:` on a definition
  (`command_spec.ServiceSpec`) or `tasks.service`, snapshotted in `jobs.service`; their own agent slots
  (`max_services`, capability `services`); `service_jobs.py` (graceful `stop`/restart via `job.stop`, `ready` and
  `watch` from output, `parse_running` re-parses while they run with `parse_job(partial=True)`). A stopped service
  ends as succeeded. Web `ServicePanel.svelte`.
- Parsed outputs (Phase 2b): `parsers.py` is the registry (`@parser(name, type, ...)`, pure
  `(bytes, options)` → JSON functions, raise `ParseError`; parse XML only through
  `defusedxml`; run user regexes through `regex` with a timeout). Each parser declares an
  `Options` model and a sample file in `parser_samples/` (the Parsers page and
  `test_every_sample_parses` rely on it).
  `outputs.py` runs them after `job.finished` in a background task using the job's
  `output_specs` snapshot and stores `JobOutput` rows, publishing `job.outputs`.
  Parsers in the library: YAML (`parser_spec.py`: format + field map, or `format: javascript` with
  `code` defining `parse(text)`, run by `js_sandbox.py` in a V8 isolate with no files, network or
  imports, 3 s and 256 MB; never run user code as Python on the server),
  `parser_definitions`, registered next to the built-ins by `parser_library.py`
  (`parsers.get` / `all_parsers`, not `PARSERS`, when the library's count). Output its parser
  couldn't read (`outputs.is_mismatch`) gets an AI draft as a `ParserProposal`
  (`ai.draft_parser` runs every draft on the real output; `services.apply_parser_proposal`
  re-reads the job, inline `parser_spec` or `save_as`). A playbook step with `ask`/`ai` pauses
  on it (`result.parse`); `ai` steps use the draft by themselves (`ai.draft_parsers`). Saving to
  the library is always a person's choice. Web: `ParserEditor` (its Reference button opens `ParserGuide`: examples that load into the
  editor, types from `GET /api/parsers/reference`; keep its examples parsing), `ParserFix` (results and step
  decisions), `routes/parsers` (`?new=1&job=&output=`).
- Playbooks (Phase 2c): `playbook_spec.py` (YAML → `PlaybookSpec`; command steps and
  server-side transform steps, references auto-added to `depends_on`),
  `playbook_transforms.py` (the transform ops), `services._advance` (runs ready steps,
  stores transform/skip results in `playbook_runs.step_results`, settles the run).
  `docs/PLAYBOOK_SPEC.md` is the authoring spec (keep it in sync with the format);
  `check_against_library` validates against the command library on save and in
  `POST /api/playbooks/validate`.
  Built-in library: `tools/`, `commands/`, `playbooks/` ship real tooling (nmap, NetExec,
  ffuf, httpx, gowitness, nuclei, subfinder, dnsx, testssl.sh, ssh-audit, trivy, curl). A built-in whose
  file is removed is retired at the next start (`_retire_builtins`; cards keep their command
  line). The no-network demo commands and playbooks (`pipeline-demo`, `branching-demo`,
  `ai-resolver-demo`, `demo-*`) are test fixtures in `server/tests/fixtures/`: conftest builds
  the tests' library from the built-ins plus those. Copy them into `commands/`/`playbooks/`
  locally to watch them in the UI (agent `--allow-host --max-concurrency 4`); don't ship them.
- Branching: `playbook_conditions.py` (`when` condition trees, `expect`), step `join` and
  `on_failure` in `playbook_spec.py` (`readiness`, `step_statuses`, `run_outcome` are pure;
  test them without a DB). Conditions and expectations stay raw dicts on the step and are
  parsed on demand (like transform ops) so specs survive `model_dump` → `model_validate`.
  A stored step result with `job_id` overrides that job's status (a judgement or decision);
  a newer job supersedes it. `on_failure: ask` pauses a step (`attention`) and calls
  `notifications.notify`; `services.resolve_step` applies retry/continue/skip/fail and takes
  an `actor` for non-human resolvers. The `branching-demo` test fixture exercises all of it.
- Run cards (3h): a run is one board card (`playbook_runs.card_id`, `TaskOut.run` summary,
  `services._card_to_review`, `ensure_run_cards`); step cards have `playbook_step_id` and are
  filtered out of the board (server `get_board`, client `BoardStore`). Web: `RunPanel.svelte`
  in TaskDialog's Run tab; the board page opens `?step=` on top and redirects step links.
- HTTP actions (docs/ACTIONS.md phase 1): a definition with `kind: http` (`http_spec.py` parts on
  `CommandSpec`) is a request the Castor server sends. `http_render.py` fills arguments and variable
  fields in one pass, escaped per place (never substitute twice: an argument's text must not be
  read again for placeholders). `enqueue_job` sets `jobs.kind`; the dispatcher's `_to_server` hands
  it to `orchestrator/server_runner.py`, which fixes `jobs.request` on first start (no variable
  value ever) and drives the gateway's own `job.log`/`job.finished` handlers with a
  `ServerConnection` (agent id None: guard `db.get(m.Agent, …)` on it). Paging, batches, retries,
  parking (`JobStatus.waiting`, `resume_at`, `jobs.progress`, `server_runner.recover` at startup),
  rate limits (`rate_limits.py`, `tasks.rate_limit`, `variable_sets.rate_limit`, `rate_buckets`).
  Every outbound request the server makes for people goes through `outbound.py` (`client()` for
  httpx, `resolve_sync` for urllib; alert channels too). HTTP cards can't be detached or edited by
  hand; `command_library.forget_definition` makes them manual when their definition goes. Tests:
  `tests/test_http_actions.py` (a fake API on loopback, allowed by conftest's
  `CASTOR_HTTP_ALLOW_ADDRESSES`). Web: `CommandArgsForm` preview, `TaskDialog` `isHttp`, the
  Library's HTTP folder (`lib/library.ts` `HTTP_FOLDER`, `requestText`), Settings → General.
  Phase 2: a card's `agent_selector` on an HTTP card means "sent through" (`jobs.via_agent_id`,
  chosen in `_to_server` among agents with `capabilities.http`); the runner still decides
  everything and the agent only proxies single requests (`gateway.http_request`, agent
  `http_proxy.py`, `http.request`/`http.chunk`/`http.response`; losing the agent parks the job).
  Step cards of HTTP actions get `{}` (`services._prepare_command_step`). Phase 3, MCP actions
  (`kind: mcp`, an `mcp:` block since `tool:` is taken): `mcp_connections` (Settings → MCP servers,
  `api/mcp_connections.py`, admins), `mcp_client.py` (protocol; `HttpSession` through `outbound`;
  `StdioHub` for stdio programs agents run via `mcp.start`/`mcp.send`/`mcp.message`, agent
  `mcp_bridge.py`, capability `mcp_stdio`), `mcp_connections.py` (secrets from the connection's
  variable set into headers/env, agent choice, `check`, `draft_definition`), runner `_call_mcp`.
  `command_library.ACTION_KINDS`/`is_action` cover both kinds. Also `transport: sse` (`mcp_client.SseSession`, the older
  HTTP+SSE; its message endpoint must be same-origin); a stdio connection must name its projects and the hub keys its
  programs by (connection, agent, project), so projects never share one. MCP servers travel in exports
  (`library/mcp_servers.json`, `transfer.MCP_LOCAL` left out). Try it: `POST /api/commands/{id}/try` (a card made and
  archived at once; web `library/TryAction.svelte`). A step's `rate_limit`/`send_from` (HTTP steps) go on its card in
  `services._prepare_command_step`. `rate_limits.Limiter.usage` (web `RateUsage.svelte`). Paged results past
  `server_runner.LARGE_RECORDS`/`LARGE_BYTES` become `records.jsonl` (`progress.records_file`; `outputs.read_inputs`
  reads it). Tests: `tests/test_mcp_actions.py`
  (a fake Streamable HTTP server; a fake agent for stdio), agent `tests/test_mcp_bridge.py`. Web:
  `routes/settings/mcp`, `McpConnectionDialog`, the Library's MCP folder and "From an MCP tool".
  Phase 4, plugin actions (`kind: plugin`): manifest `library_actions` become generated pack items
  (`plugin_library.action_items`, ids `<plugin>-<action>`); runner `_call_plugin` (forwards logs and
  progress via `plugins.job_runs`, `cancel` → `run.signal`), `plugins.actions_rate_limit`. Tests:
  `tests/test_plugin_actions.py` (a real Deno plugin). Phase 5, approvals: `confirm: true` on a
  definition or `tasks.confirm` → jobs start as `JobStatus.approval` (`services.ask_approval`,
  `decide_approval`, `POST /api/jobs/{id}/approve|reject`, `app_settings.approval_by_someone_else`);
  use `JobStatus.active()` for "unfinished" (it includes `approval` and `waiting`); a fan-out item
  with no job is `unstarted`, not `waiting`. Tests: `tests/test_approvals.py`. `Trouble` (fixed rules
  ran out) on an `on_failure: ai` step goes to `_recover` → `ai.recover_http`, a fixed list of
  moves recorded in `progress.ai_moves`; batches count values (`progress.offset`). Web:
  `agentSelector.httpSenderOptions`/`describeSender`.
- Network routes (docs/ROUTES.md): `routing.py` (pure: `RouteCaps` = a tool's/command's `route:` block, `plan` = the ways to
  try best first or why not, `raw_reason` refuses SYN/UDP scans and ping sweeps, `unfake`), `network_routes.py` (`routes`
  table: hops with vault secrets, `store_hops`/`route_out` (never secrets), `chosen_for`/`rows_for`: card `tasks.route` ("none" =
  direct) → `playbook_runs.route` → `projects.settings.route`, an agent's `agents.route` chained in front; a missing route stops
  the job, never runs it unrouted; `routes.agents` ({ids, tags (any of)}, null = any agent) limits which agents a job on it goes
  to (`network_routes.allows`, web `routeAllows`: dispatcher, fan-outs, tests, an agent's own route); host keys trusted on first use, `host_key_pending` stops it; `payload` (secrets) only in
  job.run/route.test/http.request; `outside_scope` makes `enqueue_job` ask for approval), `api/routes.py`, MCP `*_route` tools.
  `{{ route }}` renders `${CASTOR_ROUTE_ARGS}` (unquoted). Agent: `route_chain.py` (stdlib; SSH hops are OpenSSH `-D` with
  ProxyCommand through "stage" SOCKS servers; the box's iptables redirect + kill switch + stand-in DNS 198.18/15) and
  `routes.py` (`RouteManager`: a `castor-route` box per route with a container runtime, `LocalRoute` without; `apply`).
  Container jobs join the box (`--network container:`), a card's own `--network` gives way. Box stand-ins come back in
  `job.finished.route_names` → `jobs.route_info.names` → `outputs` puts names back. `jobs.route_info.segment` is the
  vantage point (`assets.segment_of`). Web: `routes/routes` (`RouteChain`, `HopEditor`), `RouteChoice` (TaskDialog,
  RunPlaybookDialog, ProjectDialog), agent edit, `lib/routes.ts`. Tests: `tests/test_routes.py`, agent `test_route_chain.py`
  (real OpenSSH against asyncssh servers).
- Command inputs (`inputs:` on a definition, `{{ input.name }}`, `text` args): `job_inputs.py` (filled at dispatch, delivered as
  `job.run` files in `.castor/inputs/`, kept in `jobs.inputs`; prepared before the job is changed, so no lock waits on a plugin).
  Plugin hooks: `plugin_hooks.py` (`job.prepare`: a plugin's command's inputs and env as it's sent, a failure fails the job;
  `assets.map`: its parser's results as assets via `assets.record_bulk`), manifest `HookSpec`, SDK `ctx.hooks.on`. The Ansible
  plugin (castor-plugins `plugins/ansible`) is the user: inventory from assets, a results callback, facts as hosts; its tests are
  `tests/test_plugin_hooks.py` (the official one needs a castor-plugins checkout beside this repo).
- Previews and retries: a definition's `preview:` (a dry run, its args over the card's; `tasks.preview`, step `preview`) and
  `retry_failed:` (which output rows failed, into which argument; step `retry_failed: N`). `services.enqueue_job`
  (`args_override`, `purpose` preview|retry, `follows`, `ask_why`), `render_with`, `after_preview` (from the gateway's finish, before
  its commit: the real run waits in `approval`), `failed_to_retry`/`retry_failed` (`/api/jobs/{id}/retry-failed`). A job's
  `args_override` must reach everything that reads its args (command line, inputs, hooks, an action's request); the card's
  `command_args` never change. Tests: `tests/test_previews.py`; the AWX plugin's (castor-plugins `plugins/awx`, a library action
  that returns `error` to fail with its output) `tests/test_awx_plugin.py` against a fake AWX.
  SSH hosts from an Ansible inventory: `ansible_inventory.py` (pure), `/api/ssh-hosts/inventory|from-inventory`, a run's output
  named `inventory` offers them (web `InventoryHostsDialog`); `tests/test_ansible_inventory.py`.
- Manual work: `manual_runs.py` (output pasted, or from a comment, post or run, ranked against every parser
  (`rank`) and brought into a card as a finished job with `runner = "manual"`, `origin`, one output `results`; unread
  without a parser, for the AI to draft one; never records absences), `api/manual_runs.py` (`/api/parsers/try`,
  `/api/tasks/{id}/manual-runs`), web `ParseOutputDialog`. Shell cards: `tasks.shell`, `shells.py` (the command is
  the shell, tty, no timeout, no prompt alerts, leaving it succeeds), New card → Shell opens it with `?control=`
  (`JobConsole` `autoControl`). Where it opens: web `ShellWhere.svelte` (the agent's own shell, `lib/shells.ts` presets Debian/Alpine,
  or any image); a strict route refuses a shell with no image before it starts (`shells.route_refusal`, a 409 from run; the route
  plan's `runs_in: host` for it).
- Tools (Phase 3a): `tool_spec.py` (YAML → `ToolSpec`: `image`, `build` recipe, `host`;
  `way_for` picks one per agent; recipe tags hash the recipe), `tool_library.py` (built-ins
  from `CASTOR_TOOLS_DIR` = `tools/`), `api/tools.py`. Commands say `tool: <id>`; the
  dispatcher resolves it into `job.tool` and the agent's `tools.py` pulls/builds/checks it.
  A recipe's `check` must exit 0 (it is the last build step). Never add tools to the agent
  image.
  Web: one Library page (`routes/library`, `?c=<command>` / `?t=<tool>` / `?new=`): tools are
  folders and their commands the rows, a detail pane per item (YAML is edited there), facets
  and grouping in `lib/library.ts` (pure, meant for the playbook palette too), rows in
  `components/library/CommandRow.svelte`. `/commands` and `/tools#id` redirect into it.
  Command usage (board cards you can see, playbooks) is `command_library.usage` and
  `GET /api/commands/{id}/usage`.
- People (Phase 3b): `people.py` (who can see a project, `@mention` parsing, assignee checks).
  Groups: `api/groups.py`, `groups`/`group_members`/`project_groups`. Visibility is
  `access.member_project_ids` (direct members plus groups), so use it, not `project_members`
  alone. `@group` expands to members; handles share a namespace with usernames
  (`people.handle_taken`). SSO keeps `sso_group` groups in step (`sso.sync_groups`). Web:
  `routes/settings/groups`, `GroupDialog`, groups in `MembersDialog`, `people.mentionables`.
  Approver groups: `projects.settings.approvers`, `tasks.approvers`, `asset_triggers.approvers` (group ids;
  `people.approver_groups`/`may_approve`/`approver_people`) decide who approves waiting runs and trigger fires; changing
  them needs a current approver. A card's `alerts.groups` are told when it finishes. Web `GroupPicker`.
  `tasks.assignees` and `comments.mentions` hold user ids as strings; `tasks.group_assignees` group ids
  (check "is it mine" with `people.assigned_to`/`my_group_ids`, web `people.assignedTo`). Personal notifications
  (`task.assigned`, `comment.mention`) use `notify(user_ids=..., webhooks=False)`. Web:
  `lib/people.svelte.ts` (per-project people + mention chips), `mentionSuggest.svelte.ts`.
  Person pages (3c): `api/people.py` (`/api/people`, `/api/people/{username}`, scoped to the
  viewer's projects), web `routes/people/`. Admin pages live under `routes/settings/` (its
  `+layout.ts` refuses non-admins; add sections to `SECTIONS` in its `+layout.svelte`).
- Assets (Phase 3f): `assets.py` (types and identity keys, `observe` to record and merge,
  parser mappings in `_map`/`MAPPED_PARSERS`, `parse_where` filters, scope, triggers and
  `run_fire`), `api/assets.py`; ingest is called from `outputs.parse_job`. Credential secrets go
  through `vault`, never into `fields`. Web: `routes/projects/[id]/assets`, `AssetDialog`,
  `TriggerDialog`, `AssetRefDialog` (assets as list arguments via `ListArgInput`).
  History across runs: `asset_history.py` (`record_absent` after a finished run: what its coverage took in and it didn't
  see becomes an `absent` observation and `assets.missing_since`; coverage is the card's targets minus `exclude`, plus
  nmap's `<scaninfo>` ports for services; only parsers in `ABSENCE` speak for absence; `timeline` and `project_changes`
  are new/changed/gone/back). Web `AssetChanges.svelte` (the Assets page's Changes tab), `lib/assetChanges.ts`, the
  History list in `AssetDialog`. A new parser that can say what it didn't find goes in `ABSENCE` with a `covers` rule.
  Evidence: `evidence.py` (`asset_evidence`; a `list<url>` row's `screenshot`/`certificate`/`headers`/`files`; a screenshot's
  `look` is a perceptual hash and the asset's `look` field only changes past `LOOK_DISTANCE`, so "looks different" is a field
  change; trigger condition op `changed`; `keep_on_delete` keeps the pictures when a card goes; `group_by_look` for the
  gallery). GoWitness: `gowitness.results` parser, `tools/gowitness.yaml`, `commands/gowitness-screenshots.yaml`. Web
  `AssetGallery.svelte` (Gallery tab), `ScreenshotCompare.svelte`, the Evidence section of `AssetDialog`.
  Vantage points: `agents.segment` (admins) → `asset_observations.segment` on every observation; `segmentation.py` (`matrix`
  for the Reachability tab, rules in `projects.settings.segmentation`, `after_ingest` records findings as vulnerabilities,
  `check`); `asset_history.timeline` is per segment (`reached`/`unreached`; an unreached absence doesn't set `missing_since`).
  Web `AssetReachability.svelte`, "Compare by segment" on a fan-out card's Output, Seen from in `AssetDialog`.
  Detection: an output's `asset:` hint maps `list<string>` lines (`_map_hint`: host, domain, url, service, share,
  NetExec login, vulnerability; target from `default_target`). `assets.status` is confirmed|suggested|dismissed and
  `confidence` the best of its observations (`CONFIDENCE`; `SUGGESTING` sources only suggest, never fire triggers,
  and don't revive a dismissed one); `query`/search/arguments see confirmed ones only. A host seen by name and by
  address is folded (`_find`, `_fold_host`, `merge`, `_rehome` moves its services and shares). Mentions:
  `assets_text.py` (`extract` from text: comments, posts, card descriptions, notes via `after_text`; job output no
  parser read via `after_job_output`; pictures via the AI `after_picture` → `llm.complete(images=…)`, purpose `assets`),
  per-project `settings.asset_mentions` (on unless False) and `ai_read_pictures` (off). Web: the Suggested tab, whose
  Sort with AI (`assets_text.sort_suggestions`, `POST …/assets/suggested/sort`) only advises real/noise/unsure.
  Scope is named groups plus shared exclusions (`settings.scope = {groups: [{name, include}], exclude}`; `scope_of`
  also returns `include`, every group's entries, and reads an older `{include, exclude}` as one group "Scope");
  `scope_groups(project, asset)` per asset, `?scope=<group>|*|-` on the list, `POST …/scope/add` for one entry.
  `assets.check_scope` (`GET …/scope/check?q=`: one address, hostname or URL; MCP `check_scope`). Web: the Assets page's scope
  bar lists entries only while short (`scopeBrief`), else a chip per group with a count; the whole list, search and the check are
  `ScopeDialog.svelte`.
  Assets have a markdown `description` (PATCH `description`; mentions in it are suggested, source `asset`).
  Relationships: `asset_links` with kinds in `assets.LINK_KINDS` (each reads both ways and lists the type pairs it
  fits; `related` fits any), recorded by `assets.link` (pass the observation's source via `_link_src`; new ones go to
  `Batch.links`, the feed and `on_event: linked` triggers, which render `{{ other.x }}`/`{{ link.x }}`). Kinds and
  their reverses are `where` fields (`_relations`). Web: `AssetRelationships.svelte` (Relationships tab, list or
  `AssetGraph.svelte`, a hand-rolled force layout in SVG), relationships in `AssetDialog`, `assetTypes.relationsOf`.
- Search (Phase 3g): `search.py` (one permission-scoped query per kind of thing over the live
  tables; add new kinds to `TYPES` and a `Searcher` method; give hits `keys` (exact identifiers) and order the query
  with `_closest_first` so `score` can rank them; `KIND_WEIGHT` for the kind; a "best" group leads) behind `GET /api/search`; web
  `CommandPalette.svelte` (Ctrl/Cmd+K, `lib/palette.svelte.ts`). `m3/Select` searches its
  options automatically past 7 (options can have `description`, `group`, `keywords`).
- AI (3e): `llm.py` (provider `KINDS`, adapters in `call`, httpx only, no SDKs; `complete`
  walks the purpose's chain with fallback, `check` rejects unusable answers), `ai.py`
  (resolver for `on_failure: ai` and Ask AI, `generate` validates drafts with the real spec
  parsers and repairs, regex suggestions, failure explanations). Never send variable values;
  logs are already masked. Tests use a local fake model server (`tests/test_ai.py`).
  The `ai-resolver-demo` fixture + `demo-trouble` (tests/fixtures) act out five realistic failures (timeout,
  harmless exit 1, renamed flag, prompt injection, missing key) to watch the resolver; run an
  agent with `--allow-host` (the flaky scenarios remember attempt 1 in `$TMPDIR`).
- AI summaries of runs: `summaries.py` (`after_job` from the gateway or the end of `outputs.parse_job`,
  `after_run` from `services._settle_run`, `after_card_done` from `services.move_task` for manual cards, whose
  summary is the `ai_summaries` row with neither job nor run, written from description and comments run through
  `_scrub_text`; automatic only when `projects.settings["ai_summaries"]`, any finished
  job or run on request), `ai_summaries` (one per job or run, written again in place), `api/summaries.py`
  (`/api/jobs/{id}/summary`, `/api/playbook-runs/{id}/summary`), chain purpose `summary`. Results go out through
  `_scrub` (secret-looking keys become `[secret]`); the feed shows `summary.written` (only the latest per summary).
  Web: `AiSummary.svelte` (Output tab, `RunPanel`), `TimelineItem` `item.summary`, the switch in `ProjectDialog`.
- Alerts (3k): `alerts.py` (`PRESETS` kinds, each building one request template; `render`
  escapes `{{ var }}` per content type, never format values in yourself; hooks `job_finished`,
  `run_finished`, `decision`, `approval`; `check_long_running` sweep started in `app.py`).
  Channel secrets go through `vault`, per field. Web: `routes/settings/alerts`,
  `AlertChannelDialog`, `AlertRulesForm` (card menu and Run Playbook).
- Notifications: `notifications.py` (one row per user, `subject` to clear related ones,
  webhooks via `CASTOR_NOTIFY_WEBHOOKS` posted from a thread so a dead webhook never blocks
  a run). Web: `lib/notifications.svelte.ts` + `NotificationBell.svelte` in the rail.
- Variables: `variables.py` (kinds = typed field templates, sets = instances; `resolve` turns
  a job's bindings into env vars + files at dispatch), `vault.py` (Fernet; `CASTOR_VAULT_KEY`
  or `<data_dir>/vault.key`), `api/variables.py`. A command's `vars` slots render as
  `"${CASTOR_VAR_<SLOT>_<FIELD>}"`, so **no variable value may ever be rendered into
  `task.command`/`job.command` or stored on a job**; values exist only in the `job.run`
  message, and the gateway masks secrets in logs. The agent writes files under
  `<job dir>/.castor/` (removed after the job, never collected as artifacts) and passes
  container env by name only (`-e NAME`).
  Target lists: an argument value `{"list": id}` links a set's list field; always render
  library commands through `command_library.apply_library` (not `apply_to_task`) so these
  are expanded.
- Auth: `POST /api/auth/login` sets an httpOnly cookie; the same JWT works as
  `Authorization: Bearer`. Users have a role (viewer/operator/admin): guard mutations
  with `deps.Operator` / `deps.Admin`, and anything under a project with `access.py`
  (`project_or_404`, `task_or_404`, `job_or_404`, `check_project`, `visible_project_ids`
  for lists; 404 for what the user can't see). Events of a project only reach sockets
  whose user sees it, so keep passing `project_id` to `bus.publish` (and `user_id=` for
  one user's events). Single sign-on: `sso.py` (OpenID Connect, PKCE, `id_token` verified against
  JWKS; `resolve_user`), `api/sso.py` (public `/api/auth/sso/*`, admin `/api/sso-providers`), web
  `routes/settings/sso`, login page buttons (`sso_branding.py`: per-provider `branding` and `position`, logos in `<data_dir>/sso_logos` served publicly with a CSP that forbids everything, SVG allowed; web `SsoButton.svelte`; settings `sso_redirect` (skipped after sign-out, on `sso_error` and at `/login?local`), `sign_in_message`, `password_form`); `users.email` is admin-set (SSO links by it). Tests run a
  fake provider (`tests/test_sso.py`). SAML: `saml.py` (`protocol = "saml"`, `sso_providers.saml`; the ACS
  checks the signature with signxml and reads only its `signed_xml`, never verify XML signatures by hand;
  a cross-site POST lacks the Lax cookie, so the result goes on vault-encrypted to `…/saml/done`, which
  checks it against the cookie); tests sign real responses and try forgeries (`tests/test_saml.py`). There's always an active admin (API guard + `accounts.ensure_active_admin`
  at startup); `castor-admin` (`manage.py`) recovers accounts from the shell. Agents authenticate with their own token (`agent_tokens.py`:
  only the SHA-256 is stored; the first agent to use an unused token is bound to it) or,
  while `CASTOR_ALLOW_SHARED_AGENT_SECRET` is on, the shared `CASTOR_AGENT_SECRET`, which
  is never accepted for an agent that has or had a token. Revoke/rotate call
  `gateway.disconnect`.
- Import and export (3i): `transfer.py` (archive format, `values_for`/`remap` give rows new
  ids and rewrite ids inside JSON and text, `plan` is the preview, `run_import`), `api/transfer.py`.
  A new table that belongs to a project must be added to `PROJECT_TABLES` (in insert order)
  or it won't travel; vault-encrypted values go through `Secrets` (never plain text).
  Web: `ExportDialog`, `ImportDialog`, `LibraryTransfer`, `routes/settings/transfer`.
  Duplicating a card (3m), `services.duplicate_task`, reuses `values_for`/`remap`; a new
  table hanging off a card must decide whether a duplicate copies it.
  Depends on: `tasks.waits_on` (card ids; blocked until each is done, reported or archived: `services.unfinished_blockers`,
  `TaskOut.blocked_by`; starting a blocked card is a 409 unless `force`, web `lib/blocked.ts`); finishing a card calls
  `notify_unblocked`, and anything that changes a blocker calls `publish_waiting` after the commit. Due dates:
  `due.py` reminds a card's people (`services.card_people`) once soon and once overdue (`tasks.due_reminded`).
  Subtasks: `subtasks.py` (`tasks.parent_id`, one level deep; `summaries` → `TaskOut.subtasks`; `follow` moves the
  activity with them; `consolidate`), `api/subtasks.py`; subtasks are off the board like step cards (server `get_board`,
  client `BoardStore`), open on top via `?step=`; web `SubtaskPanel`, `GroupCardsDialog`, `ManySubtasksDialog`. A new "cards on
  the board" query must also add `parent_id.is_(None)`. One level deep, never on the board by themselves (decided). A subtask's
  `position` is its place among its siblings: column moves must not change it. Run all with `at_once` queues in
  `tasks.subtask_run` (`subtasks.pump` on each run's end). To/from playbooks: `as_playbook`, `from_playbook`.
  Archived cards: `tasks.archived_at` (`services.archive_task`/`restore_task`, `api/archive.py`); every query of
  "cards on the board" or "open cards" must add `archived_at.is_(None)` (board, dashboard counts, people's plates);
  web `BoardStore.upsertTask` drops archived ones, `ArchivedCardsDialog`.
- Plugins (phase A of docs/PLUGINS.md): `plugin_manifest.py`, `plugin_package.py`, `plugin_runtime.py` (Deno, one
  process per plugin, sandboxed: no permissions but the SDK over stdin/stdout; `check_graph` refuses imports from outside
  its folder; never run plugin code as Python), `plugins.py` (service account = a user with `plugin_id`, seeing the
  plugin's projects through `access.member_project_ids`, kept out of people lists and sign-in; a fresh token per start
  with the approved scopes; `handle_call` answers the plugin), `api/plugins.py`, SDK `plugin_sdk/mod.ts` (shipped as
  package data). Web: `routes/settings/plugins`, `PluginInstallDialog`, `PluginDialog`, `PluginActions` (project, card
  menu, asset dialog) and `lib/plugins.svelte.ts`. Official plugins live in the separate castor-plugins repo
  (`../castor-plugins`, with the directory; `nessus-import` with Deno tests: `deno task test`; `scripts/pack.py`;
  `shodan-enrich`, events and network; `bloodhound`, panels; `mail-dns-checks`, a pack). Panels (phase C):
  `api/plugin_panels.py` serves `ui:` pages sandboxed (signed address, CSP with no network, `plugin_sdk/ui.js` inline),
  `…/panels/{ui}/call` answers them (REST as the plugin, or `ctx.ui.on` handlers; viewers only GET and `readOnly`); web
  `PluginFrame.svelte` is the postMessage bridge (in AssetDialog, TaskDialog tabs, Assets page tabs, and `nav.page` pages:
  rail items after Files from `pluginPanels.for(project, 'nav.page')` in the root layout, `routes/projects/[id]/plugins/[plugin]/[panel]`,
  `lib/pluginPages.ts`). A panel's `icon` may be a file in the plugin (`UiSpec.icon_file`, checked like the plugin's
  icon, served at `/api/plugins/{id}/ui/{ui}/icon`, the panel's `icon_url`); m3 `Icon` `src` draws it as a mask in `currentColor`. Unrestricted plugins
  (phase D): `runtime: unrestricted` runs with `--allow-all`, only while restricted mode is off (`plugins.restricted`:
  `CASTOR_PLUGINS_RESTRICTED` lock or `app_settings.plugins_restricted`, changed only via `PUT /api/plugin-mode`);
  install needs the id typed (`confirm`); `CASTOR_PLUGINS_SAFE_MODE` runs none; `page.script` (unrestricted only) loads
  into Castor's page via `lib/pluginScripts.ts`. `docx-report` (sandboxed, writes the .docx itself, `ctx.api.upload`)
  and `folder-watch` (unrestricted) are the phase D plugins. `tests/test_plugins.py` runs real Deno plugins
  (skipped without Deno; a fake Shodan on localhost). Plugin events: `plugin_events.emit(db, …)` where the thing happens
  (delivered after commit, never to the plugin that caused it); add new ones to `plugin_events.EVENTS`. Per-person
  settings (`plugins.per_user`, `plugin_user_settings`, `/api/auth/me/plugins`, web `routes/plugins`): `ctx.settings` is
  only the shared ones; actions and events carry the person's merged `settings`. Asset types and relationship kinds
  from plugins (manifest `asset_types`/`link_kinds`): `assets.register_plugin` rebuilds `TYPES`/`LINK_KINDS`/`LINK_WORDS`/
  `ORDER` in place (Castor's are `CORE_TYPES`/`CORE_LINK_KINDS`), so read those dicts at call time, never copy them at
  import; a removed plugin's assets show as `orphan_type`. `source-code-review` is the example (repositories, source
  files, symbols; repo archive import in `code.ts`; a Code map panel). `tests/test_plugins.py` runs the official ones from
  a castor-plugins checkout beside this repo (`CASTOR_PLUGINS_REPO`), skipping them without one; conftest turns the
  directory off (`CASTOR_PLUGIN_DIRECTORY_URL=""`) so tests never reach GitHub. Directory (phase E): `plugin_directory.py`
  (`directory.json` from `CASTOR_PLUGIN_DIRECTORY_URL`, releases from the GitHub API, SHA-256 checked, `check_updates`
  daily → `plugins.latest_version` and admin notifications), `api/plugin_directory.py`, preview with `directory`; web
  Browse tab (`PluginDirectory`, `DirectoryCard`), `routes/settings/plugins/directory/[id]`, `publishers/[id]`. Plugin
  repositories (docs/PLUGINS.md): `plugin_repos.py` runs the real `git` (transports in `CASTOR_PLUGIN_GIT_PROTOCOLS`; never put a
  secret in argv, a URL or git config: HTTPS through `GIT_ASKPASS` and its env, SSH through a 0600 key file in a temp folder;
  ssh `known_hosts` per repository, trusted on first use), a bare clone one commit deep read with `ls-tree`/`cat-file`, folders
  with a castor-plugin.yaml packed like castor-plugins' pack.py, source `repo:<id>:<folder>`; `plugin_directory.check_forever`
  runs the directory's and the repositories' checks; web `PluginRepositories`, `PluginRepositoryDialog`, `RepoPlugins` (in
  Browse); tests `tests/test_plugin_repos.py` (file://, `git http-backend` behind Basic auth, an asyncssh server). Packs:
  manifest `contents` + `library/<kind>/*.yaml` (`plugin_library.py`), `origin = "plugin:<id>"`, read-only like
  built-ins: check `plugin_library.read_only(origin)` (not `== "builtin"`) in library APIs, web `lib/origin.ts`.
- Company branding (Settings → Branding): `branding.py` (app_settings `brand_name`, `brand_tagline`, `report_footer`,
  `powered_by`; logo files in `<data_dir>/branding`, named by the `branding_logos` app_settings row, which isn't an AppSettings
  field so the settings form can't point it anywhere; `clients.logo_file`/`logo_dark_file`), `api/branding.py` (`/api/branding`
  and its logos public, served with the sign-on logos' CSP). Web: `lib/brand.svelte.ts` (from the root layout load; every `<title>` ends with `{brand.windowName}`: the company's name, Castor in the installed app), `BrandLogo` (light/dark), the rail and sign-in page, `hooks.server.ts` `%castor.brand_head%`
  (`lib/server/branding.ts`: the tab's favicon; the manifest, touch icon and app name stay Castor's), `report.py` (header logos, footer line).
- Instance settings admins change in the UI: `app_settings.py` (`AppSettings` fields are the
  keys and defaults), `api/app_settings.py`; web `lib/appSettings.svelte.ts`,
  `routes/settings/general`. Env-level config stays in `config.py`.
- API tokens (Phase 4a): `api_tokens.py` (`castor_pat_` tokens, `SCOPES`, `RULES` mapping
  every method+path to a scope; unmapped routes refuse tokens), checked in `deps.current_user`;
  `user.api_token` carries it, and `access.py` applies its project limit. **A new endpoint
  needs a rule in `RULES`** (`test_every_route_has_a_scope`). Token management, password and
  profile are session only. Web: `routes/tokens` (yours), `routes/settings/tokens` (admins).
  API reference at `/api/docs`.
- MCP server (4b): `mcp.py` (`TOOLS`: each tool is one REST endpoint, called in-process with the
  caller's own token, so it inherits that endpoint's scope and checks; never re-implement checks
  there; `RESOURCES` the same for `castor://` URIs), `api/mcp.py` (`POST /api/mcp`, bearer only).
  Its calls mark activity `payload.via = "mcp"` (`api_tokens.via`, set in `deps.current_user` from
  a startup key). `castor-mcp` (agent `mcp_stdio.py`, stdlib only) bridges stdio clients. Web:
  `McpConnect.svelte`. Plugins add tools (manifest `mcp_tools`, SDK `ctx.mcp.on`): `api/plugin_tools.py` lists and calls
  them (approved in `granted.mcp_tools`, the plugin's projects, read-only or write access), `mcp.plugin_tools` and
  `_call_plugin_tool` put them on the server as `<plugin>__<tool>`; keep Castor's own tool names free of `__`.
  Files: `read_file` and `castor://attachments/{id}` (`mcp._read_file`/`_fetch_file`; pictures as MCP `image` content,
  scaled by `_picture`; text behind `FILE_NOTE`; other bytes as a blob).
  Prefer `_auto(...)` for new tools (inputs come from the endpoint's OpenAPI). A UI action
  should have its tool, apart from the deliberate gaps listed above `TOOLS +=`.
- SSH hosts: `orchestrator/ssh.py` (a `HostLink` per host keeps an asyncssh connection and
  registers it with the gateway as an agent whose `ws` is an in-process `SshSocket`, so it
  speaks the agent protocol unchanged), `api/ssh_hosts.py` (admin), web `SshHostDialog` on the
  Agents page. Keys go through `vault`; host keys are trusted on first use (`host_key_pending`
  until an admin accepts a change, per hop). Jump hosts come from one shared SSH config
  that `ssh_config.py` parses itself (allowlist: Host, HostName, Port, User, ProxyJump,
  keepalives; never pass it to asyncssh, whose ProxyCommand/Include would run or read things
  on the server). Variable values reach the host only in `.castor/env`
  (sourced and deleted by the job's script), never in a command line. Tests run a real
  asyncssh server in a thread (`tests/test_ssh_hosts.py`).
- Agent types from plugins: `plugin_agents.py` (manifest `agent_types`, SDK `ctx.agents.on(type, {list, run})`; a
  `MachineLink` per imported machine registers with the gateway like an SSH host (`PluginSocket`; `_register`'s
  `fixed_agent_id`), `job.run` → the plugin's `agent.run`, its `agent.log` (numbered `n`) and `agent.artifact` back, checked
  against the plugin's running jobs; `PluginAgents.tick` heartbeats and re-lists; a plugin stopping takes its machines
  offline). `agents.plugin_id`/`agent_type`/`machine_ref`/`source_tags`; `api/plugin_agents.py` (admins); a plugin
  machine's tools are `kind: plugin` (`dispatcher.tool_way`). A setting with `network: true` lets a sandboxed plugin
  reach the host an admin sets (`plugins.network_hosts`). Web `PluginAgentsDialog` (Agents → Add from a plugin). Tests
  `tests/test_plugin_agents.py` (a Deno fleet plugin; the official `saltstack` against a fake salt-api).
- Config is `pydantic-settings` with the `CASTOR_` prefix (`config.py`).
- SQLite uses `NullPool` (aiosqlite connections are bound to the event loop that opened
  them; the test client runs WebSocket sessions on another loop), WAL and a 30 s `busy_timeout` (`db.py`; in the
  default rollback journal an open read held up every commit). Copy a SQLite database with `db._copy_sqlite`
  (SQLite's backup API), never a file copy: recent changes can still be in the `-wal` file.
- Tests use Starlette's `TestClient` with a temp SQLite DB (or
  `CASTOR_TEST_DATABASE_URL`, e.g. a throwaway Postgres container) set via env vars in
  `tests/conftest.py` **before** the app is imported; the `auth` fixture clears the login
  cookie so tests authenticate only via the Bearer header. Test files share one database, so
  don't assume a test's data is the only data (look agents/projects up by name); the fake agent in `test_flow.py`
  is the reference for the wire protocol.

### Agent (`agent/castor_agent`)

`agent.py` is the connection loop (hello → `job.run`/`job.cancel` → `job.*` replies,
heartbeat). Each job gets its own directory `<workdir>/<job_id>/`. `runtime.py` builds the
argv: with an image it runs
`<podman|docker> run --rm --network <net> -v <job dir>:/work:Z --entrypoint /bin/sh image -c cmd`
(the entrypoint is overridden because tool images such as `instrumentisto/nmap` set it to the
tool itself; images therefore need `/bin/sh`),
otherwise `/bin/sh -c cmd` on the host in the job dir (if `--allow-host`). Commands write there as
`{{ work }}` (rendered `"${CASTOR_WORK}"`: `/work` in a container, set by the dispatcher; the job dir on
a host, set by the agent or SSH host); never hard-code `/work` in a command. After the job,
`artifacts.py` collects declared outputs and `/work/artifacts/**` (skipping symlinks and
anything outside the job dir) and uploads them with stdlib `urllib` before `job.finished`. Processes start in their own
session so cancel can `killpg`; cancel and a service's `job.stop` both go through `JobRunner._end` (the signal,
a wait, then a kill; containers via `<runtime> kill --signal`, services started with `--init`). Interactive jobs (`job.tty`, 3j) run under a stdlib `pty`
(`JobRunner._run_tty`; containers add `-t -i`) with `job.stdin`/`job.resize`/`job.signal` in and
`job.prompt` out (`PromptWatch`); other jobs get stdin from `/dev/null`. Only `websockets` is a
dependency; keep it that way so the agent stays trivially installable on target boxes.

### Web (`web/src`)

- Svelte 5 runes throughout (`$state`, `$derived`, `$props`, snippets). No stores from
  `svelte/store`; shared state is classes with rune fields (`realtime.svelte.ts`,
  `snackbar.svelte.ts`, `stores/board.svelte.ts`).
- `lib/m3/` is the Material 3 design system: `tokens.css` (generated color roles),
  `app.css` maps roles onto Tailwind v4 utilities via `@theme inline` (`bg-primary`,
  `text-on-surface-variant`, `rounded-md`, `shadow-e1`...) and defines the type-scale
  utilities (`title-medium`, `body-small`...) and the `state-layer` utility. Do not use
  raw Tailwind palette colors or Tailwind's `dark:` variant (theme is driven by
  `data-theme` on `<html>`, see `m3/theme.ts`); use the role tokens so light/dark both work.
  Each user can recolour every role from a seed (`users.theme_seed`, `m3/theme.ts` `applySeed`,
  `ThemeColorPicker`), so never hard-code a colour that should follow the theme.
  Themes (`docs/THEME_SPEC.md`, keep it and the wiki's Themes page in sync with the format): YAML compiled by
  `theme_spec.py` into CSS scoped to `html:root[data-skin='<id>']` (extra `css` nested inside it; `check_css` refuses
  anything that could escape the scope, fetch from elsewhere or run script). Built-ins in `themes/` (`CASTOR_THEMES_DIR`,
  `theme_library.py`), custom ones from Settings → Themes (`api/themes.py`, admins; `routes/settings/themes`,
  `ThemeEditor`'s Try it). `users.theme` is the choice; web `lib/themes.svelte.ts` lists them, `m3/theme.ts`
  `applyTheme` injects the CSS and caches it for `app.html`'s first paint. A theme's `colour` says what the theme colour
  does: `palette`, `accent` (`theme.ts` `accent()` sets `--theme-accent…`, see `theme_spec.ACCENT_VARS`) or `fixed`.
  `size` sets `--spacing` (Tailwind's step) and `--md-sys-typescale-scale` (app.css type styles multiply by it).
  `users.theme` null follows `app_settings.default_theme` (web `themes.effective`); the default reaches the sign-in page
  through `hooks.server.ts` (`%castor.default_theme%` in app.html). `theme_contrast.py` warns below 4.5:1 (its `CASTOR`
  colours must match tokens.css; a test checks). Custom themes are a `transfer.LIBRARY` folder.
  Themes target the `m3-*` hook classes on components (`m3-btn-<variant>`, `m3-tab`, `m3-switch`, `m3-rail-ind`,
  `m3-snackbar`, `m3-dialog`, `job-console`); give a new component one if a theme needs it, and list it in the spec.
- `lib/api.ts` is the typed client; pass SvelteKit's `fetch` in load functions
  (`api(fetch)`). `hooks.server.ts` rewrites server-side `/api/*` fetches to
  `API_INTERNAL_URL` and forwards the session cookie.
- Updates under an open tab: `lib/updates.svelte.ts` (SvelteKit `updated.check()` against `/_app/version.json` for a new
  web build, `/api/health` for a new server version; on focus, after the realtime socket reconnects, every 10 minutes),
  `UpdateBanner.svelte` (Refresh / Later), and the root layout's `beforeNavigate` makes the next change of route a full load.
- `routes/+layout.server.ts` is the auth guard. It deliberately uses `route.id` rather
  than `url` so query-string navigations (opening a card adds `?task=`) do not re-run it.
- Pages copy load `data` into local rune state and then apply realtime events on top.
  Because SvelteKit re-merges `data` on every navigation, each page guards the copy with an
  identity check (`if (data.board !== loadedBoard)`); keep that pattern or realtime updates
  and optimistic moves get reverted.
- The board page keeps the open card in the URL (`?task=<id>`) so cards are linkable.
  `BoardColumn.svelte` keeps a local copy of its tasks for `svelte-dnd-action`, computes
  the new position from neighbours, and the receiving column reports the move.
- `JobResults.svelte` renders a run's parsed outputs (tables per output type, CSV copy that
  neutralises spreadsheet formulas via `lib/csv.ts`); the card's Output tab toggles it
  against `JobConsole`. Both it and `routes/parsers` (live parser playground) render values
  with `OutputCard.svelte`.
- Comparing runs: `compare.py` (pure; records matched by an identity key, `TYPE_KEYS` then `CANDIDATE_KEYS`),
  `api/changes.py` (`/api/jobs/{id}/changes`, `/api/playbook-runs/{id}/changes`, `?base=`); web `JobChanges.svelte`
  (the Output tab's Changes view), `RunChanges.svelte` (RunPanel), `ResultChanges.svelte`, `lib/changes.ts`. A new
  output type with records should get its key in `TYPE_KEYS` and a line in `changes.ts` `describe`.
- Playbook editor: `routes/playbooks/edit/[id]` reuses `PlaybookVisualizer.svelte` with
  `editable` (connect from a node's handle, delete edges, palette drops, `onlayout`), and
  `lib/playbookEditor.ts` holds the pure spec operations (connect options, disconnect,
  rename, delete, implied dependencies). Copy state with JSON, not `structuredClone`
  (it can't clone Svelte state proxies). The server renders and checks YAML in
  `POST /api/playbooks/to-yaml` (`playbook_yaml.py`); keep its round trip exact
  (`test_playbook_yaml.py` runs every built-in playbook through it).
- Current project: `lib/currentProject.svelte.ts` (per user in localStorage). Home, Board and
  Assets in the nav (`routes/+layout.svelte`, `PhoneNav`) are the current project's; `/`
  redirects to its dashboard (or the `/projects` picker). `routes/projects/[id]/+layout.*`
  loads the project and makes it current, announcing a switch that came from a link; project
  page titles are `ProjectSwitcher.svelte`. Library pages (commands, tools, playbooks…) are
  shared; the Playbooks runs tab shows the current project's runs. The all-projects activity
  feed is Settings → Activity log (`routes/settings/activity`).
- `routes/projects/[id]/dashboard` (the project's Home) renders
  `lib/components/dashboard/Dashboard.svelte` (one `projectId`), fed by
  `api/dashboard.py` (`/summary`, `/feed`: activity events enriched with the comment, job,
  card and author). New activity types map to feed kinds in `dashboard.kind_of` and to where clicking them goes in
  `dashboard.link_for`. Every mutation that
  changes something people would care about records an activity (`record_activity`; library items
  through `services.library_activity`), or MCP work done through it never shows up in the feed.
  Reactions (`reactions.py`, `api/reactions.py`): `reactions` rows on a comment or a post (Unicode emoji, or `:name:` for a
  `custom_emojis` row an admin uploaded; raster images only, in `<data_dir>/emojis`), returned on `CommentOut`/`PostOut` and
  the feed's `comment`/`post` (`reactions.summaries`), published as `reactions.changed`; not activity. Moving a comment ⇄ post
  moves its reactions. Web `components/reactions/` (`Reactions`, `EmojiPicker`, `Emoji`), `lib/emoji.ts` (curated set, search),
  `lib/emojis.svelte.ts`, `routes/settings/emoji`. `:name:` in markdown draws a custom emoji (`lib/markdown.ts` extension, reactive
  on `customEmojis.list`; `report.py` embeds them in exports); typing `:xx` in `MarkdownEditor` suggests (`lib/emojiSuggest.svelte.ts`,
  `EmojiMenu`). Authors are notified (`reactions._tell_author`, kind `reaction`, subject `reaction:<id>` folded via `clear`).
  Posts (`api/posts.py`, `project_posts`) are comments on nothing in the timeline (`PostComposer.svelte`,
  rendered by `TimelineItem` from `FeedItem.post`). Comments and posts move (`api/moves.py`: card to card keeps
  the comment's id; post ⇄ comment converts with a backdated `created` activity; same project only;
  `MoveWritingDialog.svelte`); feed entries follow a comment to its current card.
  The Companion sits on the newest comment in Home's timeline for people who turn it on (`users.companion`,
  off by default, a switch in the account dialog; `TimelineItem` `perched`). Built-in picture
  `web/static/companion/sitting.webp` (seat line 60.5% down, `avatars.DEFAULT_SEAT`); people can upload their
  own (`/api/auth/me/companion`, session only, stored like avatars in `<data_dir>/companions`) and set
  `companion_seat` with a live preview (`CompanionSetup.svelte`); the template is
  `web/static/companion/template.png` (600×880, seat line at 532 px). Decorative, never takes clicks; the
  comment's text wraps around a float under the legs (`RichText` `room`, `.companion-room` in app.css, sized
  from the `--companion-*` variables `TimelineItem` sets), so it never covers words.
  Timeline exports: `report.py` (self-contained HTML; markdown via markdown-it + nh3; only this project's
  attachments and uploaded avatars embedded, anything else stays a link) and `api/exports.py`
  (`GET /api/projects/{id}/timeline/export`, the feed's `select_events` plus a date range; PDF by WeasyPrint
  with `report.no_fetch()`, so rendering never fetches a URL; Pango and fonts in the server Dockerfile). Web:
  `dashboard/ExportTimelineDialog.svelte`, kinds shared with Home in `dashboard/kinds.ts`. `#hashtags` are `posts.hashtags` on the server and
  `lib/hashtags.ts` in the browser: keep the two rules the same. Home filters by `?tag=`.
  A project dashboard starts with `ProjectNotes.svelte` (pinned notes, `api/notes.py`; edits
  keep earlier versions in `project_notes.history`). Pasting images into markdown boxes
  (comments, notes) goes through `lib/pastedImages.svelte.ts` + `NameImageDialog`.
  Comments, timeline posts, card descriptions and pinned notes are written in `MarkdownEditor.svelte` (Write/Preview, toolbar and
  shortcuts from `lib/markdownEdit.ts`, pure and tested by hand; @mentions, images pasted, dropped or
  picked via `PastedImages.add`, list continuation, drafts in localStorage by `draftKey`; `onsubmit` throws
  to keep the text; `fill` takes the height it's given). A pinned note is edited in a top-layer sheet
  that grows out of its tile and shrinks back into it (`ProjectNotes` `startEdit`/`finish`, FLIP with the
  Web Animations API, a fade under reduced motion). Other markdown boxes are `TextField` with `markdown` (` over a selection makes it
  code, `m3/markdownKeys.ts`); never on command, YAML or key fields. Rendered markdown (`{@html renderMarkdown(...)}` or `RichText`) takes
  `use:copyableCode` (`lib/copyCode.ts`): a copy button on code blocks, inline code copies on click.
- Files (a project's every attachment, artifact, snapshot and pasted picture): `api/files.py` (`_rows` reads them
  once with card, run, step and agent; filters and `facets` in Python; zip of `ids` or a filter; Pillow thumbnails
  cached under `<data_dir>/thumbnails`, `forget_thumbnails` on delete), web `routes/projects/[id]/files` (filters in the
  address, gallery or list, choosing with Shift for a range, a floating bar for what's chosen), `FilePreview.svelte`,
  `lib/files.ts`. In the nav after Assets (`currentProject.files`). Links to `/api/…` must not be followed by the
  router: open them with `window.location` or prevent the click.
- Tags: edit them with `m3/TagInput` (pills; Enter, comma, space or Tab adds; an existing tag
  is reused whatever its case; Backspace selects then removes), fed by `lib/tags.ts` `loadTags`
  from `GET /api/tags/cards|agents|library` (`api/tags.py`: in use, most used first, a project's
  own first). Don't add comma-separated tag text fields. Renaming or merging (`services.rename_tags`,
  `TagManagerDialog`): a project's card tags, or agent tags, which also rewrite the `agent_selector`
  of cards and runs and the live `AgentConnection.tags`.
- Spoilers (`||text||`, Discord style) anywhere people write: web `lib/spoilers.ts` (the `marked` extension in
  `lib/markdown.ts`, `splitSpoilers` for the `Spoilers.svelte` component on plain text such as card titles, `maskSpoilers`
  (asterisks) for text that can't hide part of itself: snackbars, notifications, dropdown options, confirm titles, tooltips and
  aria labels, search results; the pipes never show outside an editing field;
  `revealSpoilers` is the one click/Enter handler, from the root layout, and stops the click there so a card doesn't open);
  server `spoilers.py` (the same rule: `mask`, asterisks, in chat alerts and webhooks, `html_text` and a markdown-it rule in the timeline
  export). A new place that shows a title, comment or description uses `Spoilers`/`RichText`, or `maskSpoilers` in an
  attribute. They hide from a glance, not from anyone determined (the text is in the API and exports).
- Motion: `lib/motion.ts` (`enter`/`leave` for list rows, `pop` for grid cards, `glide` for
  reorders). Use it for anything that appears or disappears live, and pass
  `{ enabled: false }` while a list (re)loads so page loads and filter changes don't cascade.
  It honours prefers-reduced-motion (fades only) and skips hidden tabs.
- `JobConsole.svelte` is xterm.js: it loads `/api/jobs/{id}` then writes `job.log` events,
  buffering any that arrive during the initial load and de-duplicating by `seq`. Plain streams
  get CRLF and colour (stderr red, system dim); a tty job's output is written raw. Its setup
  effect must track `jobId` (a derived primitive), not `job`: the job object is replaced on
  every update. Take control uses `/ws/jobs/{id}/terminal` (`ws/terminal.py`, `interactive.py`).
- Snapshots (of job output, or of text: `/snapshot`, a card's New snapshot, code blocks via `copyCode.ts` →
  `lib/snapshots.svelte.ts`): `lib/snapshot.ts` (pure apart from the canvas: replay logs into an unopened xterm `Terminal`,
  logical lines, `buildScene` → `toCanvas`/`toSvg`) and `SnapshotEditor.svelte` (wrapped by `SnapshotDialog.svelte`), opened from `JobConsole`'s
  `onsnapshot` (its selection as logical lines) and a snapshot attachment in TaskDialog. The recipe lives in
  `attachments.snapshot` (`POST /api/tasks/{id}/attachments` with `snapshot` + `job_id`, `PUT /api/attachments/{id}`
  replaces one in place). Hidden text must never reach the picture: draw a bar, not the text (edited lines too).
  Syntax highlighting is highlight.js (`lib/common`, imported on demand); the per-person look is in localStorage.
