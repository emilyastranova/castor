import type { TagSuggestion } from './tags';
import type { Origin } from './origin';

/** Typed client for the Castor API. Works in the browser and in SvelteKit load functions. */

export type UUID = string;

export type UserRole = 'viewer' | 'operator' | 'admin';

export interface User {
	id: UUID;
	username: string;
	display_name: string;
	/** Set by admins (or verified by a sign-on provider); single sign-on links accounts by it. */
	email?: string;
	/** viewer: read-only; operator: works in their projects; admin: everything. */
	role: UserRole;
	is_admin: boolean;
	disabled_at: string | null;
	created_at: string;
	/** What to show as their picture (null: initials). */
	avatar_url: string | null;
	avatar_kind: AvatarKind;
	avatar_link: string;
	gravatar_email: string;
	/** An uploaded picture exists (so it can be switched back to). */
	has_upload: boolean;
	/** Their theme colour (#rrggbb), or '' for the default palette. */
	theme_seed: string;
	/** Their theme: "" for Castor's own, null (never picked) for the instance default
	 *  (lib/themes.svelte.ts `effective`). */
	theme: string | null;
	/** The Companion on their timelines (off by default): their own picture (null: the built-in
	 *  one) and its seat line, 0–1 from the top. */
	companion?: boolean;
	companion_url?: string | null;
	companion_seat?: number;
	/** Only from /auth/me: the groups they're in (agents limited to some people count them). */
	group_ids?: UUID[];
}

export type AvatarKind = 'initials' | 'upload' | 'url' | 'gravatar';

/** A user as everyone sees them (pickers, member lists). */
export interface UserBrief {
	id: UUID;
	username: string;
	display_name: string;
	role: UserRole;
	avatar_url: string | null;
}

export interface Client {
	id: UUID;
	name: string;
	notes: string;
	created_at: string;
	/** Its logo (on its projects' exports), and one for dark themes; null: none. */
	logo_url?: string | null;
	logo_dark_url?: string | null;
}

/** The company's branding (Settings → Branding). `name` "" is Castor's own. */
export interface Branding {
	name: string;
	tagline: string;
	powered_by: boolean;
	mark_url: string | null;
	mark_dark_url: string | null;
	wordmark_url: string | null;
	wordmark_dark_url: string | null;
	/** The square logo's type (the installed app's icon says it). */
	mark_type: string | null;
}
export type BrandLogo = 'mark' | 'mark_dark' | 'wordmark' | 'wordmark_dark';

export interface Project {
	id: UUID;
	codename: string;
	name: string;
	kind: string;
	status: string;
	client_id: UUID | null;
	description: string;
	start_date: string | null;
	end_date: string | null;
	settings: Record<string, unknown>;
	created_at: string;
	updated_at: string;
}

export interface ProjectSummary extends Project {
	client_name: string | null;
	task_count: number;
	done_count: number;
	running_count: number;
}

export type ColumnRole = 'backlog' | 'todo' | 'active' | 'review' | 'done' | 'reported';

export interface Column {
	id: UUID;
	project_id: UUID;
	name: string;
	position: number;
	role: ColumnRole | null;
	wip_limit: number | null;
}

export type TaskKind = 'manual' | 'command';
export type JobStatus =
	| 'queued'
	| 'dispatched'
	| 'running'
	| 'succeeded'
	| 'failed'
	| 'cancelled'
	| 'lost'
	/** An HTTP action waiting for a rate limit or the API's Retry-After (until resume_at). */
	| 'waiting'
	/** Waiting for a person to approve it (its definition says confirm: true, or its card asks). */
	| 'approval';

export interface Job {
	id: UUID;
	task_id: UUID;
	agent_id: UUID | null;
	/** Shared by the jobs of one run on several agents; each goes to its target agent. */
	batch_id?: UUID | null;
	target_agent_id?: UUID | null;
	command: string;
	image: string | null;
	tool?: string | null;
	container_flags?: string[];
	status: JobStatus;
	exit_code: number | null;
	error: string | null;
	queued_at: string;
	dispatched_at: string | null;
	started_at: string | null;
	finished_at: string | null;
	stdout_bytes: number;
	stderr_bytes: number;
	/** Parsed outputs the command definition declared at dispatch (null for free-form commands). */
	output_specs: OutputSpec[] | null;
	/** Runs in an interactive terminal: raw terminal output; people can type into it. */
	tty?: boolean;
	/** The terminal's size as the person in control set it. */
	tty_size?: { cols: number; rows: number } | null;
	/** The prompt an automated run is waiting at (until someone types). */
	waiting_input?: string | null;
	/** Who took the terminal over. */
	input_by?: UUID | null;
	/** What it does: "command" (an agent runs it) or "http" (a request; docs/ACTIONS.md). */
	kind?: ActionKind;
	/** "server": the Castor server ran it, not an agent. "manual": output someone brought in to parse. */
	runner?: string | null;
	/** A manual run: where its output came from. */
	origin?: ManualOrigin | null;
	/** The input files it was given ({name: {file, content}}): an Ansible inventory, a playbook. */
	inputs?: Record<string, { file: string; content: string }> | null;
	/** Argument values over the card's for this job only (a preview's, a retry's failed hosts). */
	args_override?: Record<string, unknown> | null;
	/** preview: a dry run before the real one; retry: only what failed in follows_job_id. */
	purpose?: 'preview' | 'retry' | null;
	/** The job it comes after: the preview a real run waits behind, the run a retry retries. */
	follows_job_id?: UUID | null;
	/** An HTTP action sent through an agent: the agent whose network it went out from. */
	via_agent_id?: UUID | null;
	/** The network route it went through (no secrets) and how the agent applied it. */
	route_info?: JobRoute | null;
	/** Who started it (null: Castor, a trigger or a playbook with no person). */
	created_by?: UUID | null;
	/** Who let a run that waited for approval go, and when. */
	approved_by?: UUID | null;
	approved_at?: string | null;
	/** A waiting HTTP action carries on at this time. */
	resume_at?: string | null;
	/** Pages and batches done, so a retry carries on from there. */
	progress?: {
		pages?: number;
		items?: number;
		offset?: number;
		batch_size?: number;
		page_size?: number;
		skipped?: unknown[];
		/** Moves the AI made to recover its requests (on_failure: ai). */
		ai_moves?: { move: string; reason: string; model: string; at: string }[];
		/** A service: when its output said it was up (its `ready` pattern). */
		ready_at?: string;
		/** A service being stopped (or restarted) gracefully: who asked and when. */
		stopping?: { by: UUID | null; at: string; restart: boolean };
		/** A service's lines that matched a watch pattern, newest last. */
		matches?: { line: string; say: string; at: string }[];
	} | null;
	/** A service (runs until stopped): how it stops, and what it watches for. */
	service?: ServiceSpec | null;
}

/** A command that runs until stopped (a listener, relay, capture or log tail). */
export interface ServiceSpec {
	stop_signal: 'TERM' | 'INT' | 'HUP' | 'QUIT' | 'USR1' | 'USR2';
	stop_timeout: number;
	ready?: string | null;
	watch?: { match: string; say?: string }[];
	parse_every?: number;
}

export type ActionKind = 'command' | 'http' | 'mcp' | 'plugin';

/** An MCP server Castor calls tools on (Settings → MCP servers). Secrets come from its
 *  variable set, filled into `headers` (HTTP) or `env` (stdio) as {{ field }}. */
export interface McpTool {
	name: string;
	title?: string;
	description?: string;
	inputSchema?: { properties?: Record<string, { type?: string | string[]; description?: string }>; required?: string[] };
	outputSchema?: unknown;
}

export interface McpConnectionIn {
	id: string;
	name: string;
	description: string;
	transport: 'http' | 'sse' | 'stdio';
	url: string;
	headers: Record<string, string>;
	env: Record<string, string>;
	variable_set_id: UUID | null;
	command: string[];
	tool: string | null;
	image: string | null;
	agent_selector: AgentSelector;
	idle_s: number;
	project_ids: UUID[] | null;
	enabled: boolean;
}

export interface McpConnection extends McpConnectionIn {
	variable_set: string | null;
	server_info: { name?: string; title?: string; version?: string; protocol?: string; instructions?: string } | null;
	tools: McpTool[];
	checked_at: string | null;
	last_error: string | null;
	/** Definitions (kind: mcp) that call it. */
	used_by: string[];
	created_at: string;
	updated_at: string;
}

/** A library definition filled in with arguments: the command line, or an HTTP action's request
 *  (variables as written, Authorization as ••••). */
export interface RenderedCommand {
	command: string;
	image: string | null;
	container_flags?: string[];
	kind?: ActionKind;
	request?: { method: string; url: string; headers: Record<string, string>; body: string | null } | null;
}

export interface LogChunk {
	seq: number;
	stream: 'stdout' | 'stderr' | 'system';
	data: string;
	ts: string;
}

export interface HostResult {
	ip: string;
	hostnames: string[];
	status: string;
}

export interface ServiceResult {
	host: string;
	port: number;
	proto: string;
	state: string;
	name: string;
	product: string;
	version: string;
}

export interface UrlResult {
	url: string;
	status: number | null;
	length: number | null;
	words: number | null;
	lines: number | null;
}

export interface SmbHostResult {
	host: string;
	port: number;
	name: string;
	domain: string;
	os: string;
	signing: boolean;
	smbv1: boolean;
}

export interface PlaybookInputSpec {
	name: string;
	type: 'string' | 'number' | 'boolean' | 'list' | 'varset' | 'text';
	/** varset inputs: the variable kind to pick a set of. */
	kind?: string | null;
	description: string;
	required: boolean;
	default: unknown;
	example: unknown;
	choices?: string[] | null;
}

/** A server-side step between commands: reshapes upstream outputs (no card, no agent). */
export interface TransformSpec {
	/** `{{ steps.<id>.outputs.<name> }}` reference(s); several are concatenated. */
	input: string | string[];
	/** Each op is a one-key mapping (`{ filter: {...} }`, `{ pluck: 'ip' }`) or a bare name. */
	ops: (Record<string, unknown> | string)[];
	output: { name: string; type: string | null };
}

export interface PlaybookStepSpec {
	id: string;
	name: string;
	kind: 'command' | 'transform';
	command_ref: string | null;
	transform: TransformSpec | null;
	description: string;
	/** Includes the steps referenced in args / transform input (added by the server). */
	depends_on: string[];
	args: Record<string, unknown>;
	skip_if_empty: boolean;
	/** Command variable slot → `{{ inputs.x }}` or a variable set name. */
	vars?: Record<string, string>;
	/** Run only when this holds (see PlaybookCondition); otherwise the step is not_taken. */
	when?: PlaybookCondition | null;
	join?: 'all' | 'any' | 'always';
	on_failure?: 'stop' | 'continue' | 'ask' | 'ai';
	/** Run again up to this many times with only what failed (its command's retry_failed), before on_failure. */
	retry_failed?: number;
	/** Whether its command's preview runs first; unset: the command's default. */
	preview?: boolean | null;
	/** on_failure: ai — what the AI resolver may do on its own. */
	ai?: { allow?: ResolveAction[]; edit_command?: boolean; draft_parsers?: boolean; confidence?: number; max_retries?: number; instructions?: string } | null;
	expect?: { outputs?: Record<string, Record<string, unknown>>; log?: Record<string, unknown> } | null;
	/** One card and job per item; args use {{ item }} / {{ item.field }}. */
	for_each?: { items: string; max_items?: number; concurrency?: number | null } | null;
}

/** A `when:` condition as written in the YAML. */
export type PlaybookCondition =
	| PlaybookCondition[]
	| { all: PlaybookCondition[] }
	| { any: PlaybookCondition[] }
	| { not: PlaybookCondition }
	| { step: string; status: string | string[] }
	| ({ value: unknown } & Record<string, unknown>);

export type PlaybookStepStatus =
	| 'pending'
	| 'queued'
	| 'running'
	| 'succeeded'
	| 'failed'
	| 'cancelled'
	| 'skipped'
	| 'not_taken'
	| 'attention'
	| 'blocked';

/** One test of a condition or an expectation, with what was found. */
export interface ConditionCheck {
	text: string;
	met: boolean;
	actual?: string;
}

export type ResolveAction = 'retry' | 'continue' | 'skip' | 'fail';

/** What the run stores per step: transform results, steps that never got a job, how a
 *  condition was evaluated, expectations, and decisions on paused steps. */
/** A decision on a paused step: by a person, or the AI (with its model, confidence and any
 *  command change). */
export interface StepResolution {
	action: ResolveAction;
	by: string;
	note: string;
	reason: string;
	at: string;
	ai?: boolean;
	/** A person applied the AI's suggestion (by is the person). */
	suggested?: boolean;
	model?: string;
	confidence?: number | null;
	command_before?: string;
	command_after?: string;
	/** The change in words, e.g. "replaced `--fast-mode` with `--quick`". */
	change?: string;
}

export interface PlaybookStepResult {
	status?: 'succeeded' | 'failed' | 'skipped' | 'not_taken' | 'attention';
	outputs?: Record<string, unknown>;
	type?: string;
	count?: number;
	input_count?: number;
	error?: string;
	reason?: string;
	/** Paused because this output wasn't in the format its parser reads. */
	parse?: { output: string; parser: string };
	finished_at?: string;
	/** The job this result judges (expect, or a decision); a newer job supersedes it. */
	job_id?: string;
	condition?: { met: boolean; checks: ConditionCheck[] };
	expect?: ConditionCheck[];
	resolution?: StepResolution;
	/** Every decision on the step in this run, oldest first. */
	history?: StepResolution[];
	/** The AI resolver's suggestion while the step waits (and why it didn't act, if it didn't). */
	ai?: AiSuggestion & { note?: string };
	/** for_each steps: how many item cards were made. */
	items?: number;
}

export type FeedKind = 'comment' | 'job' | 'card' | 'move' | 'board' | 'file' | 'playbook' | 'library' | 'note' | 'asset' | 'plugin' | 'agent' | 'admin';

export interface ProjectRef {
	id: UUID;
	codename: string;
	name: string;
}

/** One timeline entry on the dashboard (an activity event with what it's about). */
export interface FeedItem {
	id: number;
	kind: FeedKind;
	type: string;
	created_at: string;
	message: string;
	project: ProjectRef | null;
	task: { id: UUID; name: string } | null;
	actor: { type: 'user' | 'agent' | 'system'; name: string; avatar_url: string | null; username?: string | null };
	comment: { id: UUID; body: string; edited: boolean; mentions: string[]; reactions?: Reaction[] } | null;
	job: { id: UUID; status: string; exit_code: number | null; seconds: number | null; agent: string | null; command: string } | null;
	run_id: string | null;
	step_id: string | null;
	/** 'mcp': done through an AI assistant. */
	via?: string | null;
	/** Where a library item lives (library events). */
	link?: string | null;
	/** A post written straight into the timeline (type post.created), as it is now. */
	post?: { id: UUID; body: string; edited: boolean; mentions: string[]; tags: string[]; author_id: UUID | null; reactions?: Reaction[] } | null;
	/** An AI summary of a run (type summary.written), as it is now. */
	summary?: { id: UUID; text: string; model: string } | null;
	/** About a subtask: the activity card it's in. */
	activity?: { id: string; name: string } | null;
	/** Several entries in a row about one activity's subtasks, rolled into this one. */
	subtasks?: { id: string; name: string }[] | null;
}

/** What the AI wrote about a finished job or playbook run (server summaries.py). */
export interface AiSummary {
	id: UUID;
	job_id: UUID | null;
	run_id: UUID | null;
	task_id: UUID | null;
	status: 'writing' | 'done' | 'failed';
	text: string;
	model: string;
	error: string;
	/** Written by itself (the project has summaries on), not asked for. */
	automatic: boolean;
	updated_at: string | null;
}

/** What a moved comment or post became. */
export interface MoveResult {
	kind: 'comment' | 'post';
	comment?: Comment | null;
	post?: ProjectPost | null;
}

/** A post on a project's timeline: a comment on nothing. */
export interface ProjectPost {
	id: UUID;
	project_id: UUID;
	author_id: UUID | null;
	author_name: string;
	author_avatar: string | null;
	body: string;
	mentions: string[];
	/** Its #hashtags. */
	tags: string[];
	created_at: string;
	edited_at: string | null;
	via?: string | null;
	reactions?: Reaction[];
}

export interface DashboardSummary {
	counts: { open_cards: number; comments_24h: number; cards_24h: number; jobs_succeeded_24h: number; jobs_failed_24h: number };
	attention: { kind: 'mention' | 'decision' | 'failed' | 'approval' | 'input'; title: string; detail: string; since: string | null; project: ProjectRef | null; link: string; for_you: boolean; notification_id?: string }[];
	live_jobs: { job_id: UUID; status: string; task: { id: UUID; name: string }; project: ProjectRef | null; agent: string | null; queued_at: string; started_at: string | null }[];
	live_runs: { run_id: UUID; name: string; project: ProjectRef | null; done: number; total: number; running: number; waiting: number; started_at: string }[];
	agents: { online: number; slots: number; busy: number };
	mine: { assigned: number; opened: number; mentions: number };
	facts: string[];
	pinned: { project: ProjectRef | null; note_id: UUID; title: string; color: string; line: string; updated_at: string }[];
	found: Record<string, number>;
}

/** Something a project found (Phase 3f): a host, service, URL, domain, user, credential, share. */
export interface AssetType {
	name: string;
	label: string;
	plural: string;
	icon: string;
	identity: string[];
	/** Any one of `identity` identifies it (a host: an address or a hostname); otherwise it needs all of them. */
	identity_any?: boolean;
	default_field: string;
	fields: { name: string; label: string; type: 'text' | 'number' | 'bool' | 'list' }[];
	/** The plugin that adds it; "removed" when that plugin is gone but assets of the type remain. */
	plugin: string | null;
	description: string;
}

export interface Asset {
	id: UUID;
	type: string;
	key: string;
	label: string;
	fields: Record<string, unknown>;
	has_secret: boolean;
	in_scope: boolean;
	/** What people know about it (markdown). */
	description: string;
	/** The scope groups it falls in (Internal, External…). */
	scope_groups: string[];
	first_seen: string;
	last_seen: string;
	links: number;
	/** confirmed: in the inventory. suggested: only mentioned somewhere, waiting for someone. dismissed: not one. */
	status: 'confirmed' | 'suggested' | 'dismissed';
	/** How sure Castor is (0–100): a person 100, a tool's results 85, a mention 40–50. */
	confidence: number;
	/** A run that covered it (its targets, and for a service its ports) didn't see it, since then. */
	missing_since: string | null;
	/** Suggested ones: where they were mentioned, newest first. */
	mentions: AssetMention[];
}

/** What one observation changed: new, changed, seen again, gone (a run covered it and didn't see it),
 *  still gone, back. `before` null: the value was first reported then. */
export type AssetChangeKind = 'new' | 'changed' | 'seen' | 'gone' | 'still_gone' | 'back' | 'reached' | 'unreached';
export interface AssetFieldChange {
	field: string;
	before: unknown;
	after: unknown;
}

/** Where a change came from: the card, the command and the agent it ran on. */
export interface AssetChangeSource {
	kind: string;
	parser: string | null;
	job_id: UUID | null;
	task: { id: UUID; title: string; link: string } | null;
	command: string | null;
	agent: string | null;
	agent_id: UUID | null;
	/** The agent's network segment when it ran. */
	segment?: string | null;
}

export interface AssetChange {
	asset: { id: UUID; type: string; label: string; scope_groups: string[] };
	kind: Exclude<AssetChangeKind, 'seen' | 'still_gone'>;
	at: string;
	changes: AssetFieldChange[];
	source: AssetChangeSource;
	/** A change of look: the screenshots [before, after] (attachment ids; before may be unknown). */
	pictures?: [UUID | null, UUID];
}

/** What a run captured of an asset beyond text: a screenshot (with its look), a TLS certificate,
 *  a response's headers, a file. */
export interface AssetEvidence {
	id: UUID;
	kind: 'screenshot' | 'certificate' | 'headers' | 'file';
	at: string;
	/** A screenshot's perceptual hash, and whether it looked different from the one before. */
	look: string | null;
	look_changed: boolean;
	data: Record<string, unknown>;
	parser: string | null;
	attachment: { id: UUID; filename: string; content_type: string; size: number } | null;
	source: AssetChangeSource | null;
}

/** A segmentation rule: a network segment must not reach these assets (a run that does records a finding). */
export interface SegmentRule {
	id?: string;
	name: string;
	from: string;
	type?: string | null;
	where?: string;
	scope?: string | null;
	severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
}

/** One segment's latest word on an asset. */
export interface ReachCell {
	state: 'seen' | 'not_seen';
	at: string;
	fields: Record<string, unknown>;
	agent: string | null;
	task: { id: UUID; title: string; link: string } | null;
	job_id: UUID | null;
}

export interface Reachability {
	/** Segments runs were seen from (the columns). */
	segments: string[];
	/** Every agent's segment, for rules. */
	agent_segments: string[];
	rows: {
		asset: { id: UUID; type: string; label: string; scope_groups: string[] };
		cells: Record<string, ReachCell>;
		/** What the segments disagree on: "reach", or field names. */
		differs: string[];
		/** Segmentation rules it breaks. */
		rules: string[];
	}[];
	truncated: boolean;
	rules: SegmentRule[];
}

/** Assets with a screenshot, grouped by what they look like (biggest group first). */
export interface AssetGallery {
	groups: { size: number; items: (Asset & { screenshot: { attachment_id: UUID; at: string } })[] }[];
	/** URLs (of what's filtered) with no screenshot yet. */
	without_screenshot: number;
	total: number;
}

/** A project's scope: named groups of what's in it, and exclusions that win over every group. */
export interface Scope {
	groups: { name: string; include: string[] }[];
	exclude: string[];
	/** Every group's entries together. */
	include: string[];
}

/** Where one address, hostname or URL stands against a project's scope. */
export interface ScopeCheck {
	/** The host the text came down to (a URL's hostname, an address without its port). */
	target: string;
	in_scope: boolean;
	groups: string[];
	matches: { group: string; entry: string }[];
	/** Exclusions covering it: it's out whatever the groups say. */
	excluded_by: string[];
}

export interface AssetVerdict {
	id: UUID;
	verdict: 'real' | 'noise' | 'unsure';
	reason: string;
}

export interface AssetMention {
	source: string;
	where: string;
	excerpt: string;
	name?: string | null;
	at: string;
	link: string | null;
}

export interface AssetSource {
	kind: 'parser' | 'manual' | 'import' | 'output' | 'comment' | 'post' | 'card' | 'note' | 'ai';
	parser: string | null;
	at: string;
	job_id: UUID | null;
	task: { id: UUID; title: string; link: string } | null;
	by: string | null;
	confidence: number;
	/** In words: "a comment", "a tool's results"… */
	where: string;
	excerpt: string | null;
	link: string | null;
}

/** A kind of relationship between assets: how it reads from each end, and the types it connects. */
export interface AssetLinkKind {
	name: string;
	/** From the "from" asset: "works on". */
	forward: string;
	/** From the "to" asset: "accepts". */
	reverse: string;
	/** The reverse as a filter word: "has_admin". */
	reverse_name: string;
	/** [from type, to type] pairs; empty: any two. */
	pairs: [string, string][];
	description: string;
	/** Details usually recorded on it (offered when adding one by hand). */
	details: { name: string; label: string }[];
	/** The plugin that adds it. */
	plugin: string | null;
}

export interface AssetEnd {
	id: UUID;
	type: string;
	label: string;
	status: Asset['status'];
}

/** A relationship between two assets. */
export interface AssetLink {
	id: UUID;
	kind: string;
	forward: string;
	reverse: string;
	from: AssetEnd;
	to: AssetEnd;
	/** Details: the protocol and port a login worked over… */
	fields: Record<string, unknown>;
	note: string;
	source: AssetSource['kind'];
	parser: string | null;
	confidence: number;
	job_id: UUID | null;
	by: string | null;
	task: { id: UUID; title: string; link: string } | null;
	where: string;
	first_seen: string;
	last_seen: string;
}

/** A relationship seen from one of its assets. */
export interface AssetRelation extends AssetLink {
	outgoing: boolean;
	/** How it reads from here: "works on" or "accepts". */
	label: string;
	/** The asset at the other end. */
	asset: AssetEnd;
}

export interface AssetDetail extends Omit<Asset, 'links'> {
	provenance: Record<string, { value: unknown; source: AssetSource }[]>;
	links: AssetRelation[];
	/** A file's downloaded copy (a job artifact). */
	attachment: { id: UUID; filename: string; size: number; content_type: string } | null;
	/** What each report changed, newest first. */
	history: {
		kind: AssetChangeKind;
		changes: AssetFieldChange[];
		fields: Record<string, unknown>;
		absent: boolean;
		source: AssetSource & { command: string | null; agent: string | null; agent_id: UUID | null; segment?: string | null };
	}[];
	triggers: { id: UUID; trigger: string; status: string; reason: string; at: string; task_id: UUID | null; run_id: UUID | null }[];
	evidence: AssetEvidence[];
}

export interface AssetCondition {
	field: string;
	op: 'equals' | 'not_equals' | 'contains' | 'exists' | 'missing' | 'gt' | 'lt' | 'gte' | 'lte' | 'changed';
	value?: unknown;
}

export interface AssetTrigger {
	id: UUID;
	project_id: UUID;
	name: string;
	enabled: boolean;
	asset_type: string;
	on_event: 'created' | 'updated' | 'any' | 'linked' | 'missing';
	/** on_event "linked": a new relationship of this kind from the asset… */
	link_kind?: string | null;
	/** …to an asset of this type (any if unset). */
	other_type?: string | null;
	conditions: AssetCondition[];
	action: 'command' | 'playbook';
	target: string;
	args: Record<string, unknown>;
	once_per_asset: boolean;
	max_per_hour: number;
	/** Group ids whose members (and admins) approve its waiting fires; empty: the project's approvers. */
	approvers?: string[];
	fires: Record<string, number>;
	created_at: string;
}

export interface AssetTriggerFire {
	id: UUID;
	status: 'started' | 'waiting' | 'skipped' | 'limited' | 'failed';
	reason: string;
	at: string;
	trigger: { id: UUID; name: string; action: string; target: string };
	asset: { id: UUID; type: string; label: string };
	/** A relationship trigger: the asset at the other end. */
	other: { id: UUID; type: string; label: string } | null;
	task_id: UUID | null;
	run_id: UUID | null;
}

/** A command argument filled from the project's assets. */
export interface AssetRef {
	assets: { type: string; where: string; field: string };
}

/** Someone on the team, with what's on their plate (counted in projects you can see). */
export interface PersonBrief {
	id: UUID;
	username: string;
	display_name: string;
	role: UserRole;
	avatar_url: string | null;
	open_assigned: number;
	last_active: string | null;
}

export interface Person extends PersonBrief {
	created_at: string;
	projects: ProjectRef[];
	counts: { open_assigned: number; comments_30d: number; cards_30d: number; runs_30d: number; mentions_30d: number };
	assigned: { id: UUID; title: string; kind: 'manual' | 'command'; priority: number; column: string; column_role: ColumnRole | null; status: string | null; project: ProjectRef | null; updated_at: string; activity?: { id: UUID; title: string } | null }[];
	mentions: { id: UUID; body: string; created_at: string; author: { name: string; username: string | null; avatar_url: string | null }; task: { id: UUID; title: string }; project: ProjectRef | null; link: string }[];
}

/** One search result (GET /api/search). */
export interface SearchHit {
	id: string;
	title: string;
	snippet: string;
	link: string | null;
	icon: string;
	project: ProjectRef | null;
	at: string | null;
	/** Show the snippet in a monospace font (console output). */
	mono?: boolean;
	avatar?: string | null;
}

export interface SearchGroup {
	type: string;
	label: string;
	hits: SearchHit[];
	more: boolean;
}

export interface ProjectNote {
	id: UUID;
	project_id: UUID;
	title: string;
	body: string;
	position: number;
	/** A sticky-note color name (NoteColorPicker.NOTE_COLORS). */
	color: string;
	created_at: string;
	updated_at: string;
	updated_by: { id: string; name: string; avatar_url: string | null } | null;
	/** Earlier versions kept (see notes.history). */
	versions: number;
}

export interface NoteVersion {
	index: number;
	title: string;
	body: string;
	by_name: string;
	at: string;
}

export interface ToolAgentState {
	agent_id: UUID;
	agent_name: string;
	/** How it would get the tool: image (pull), build (recipe) or host; null if it can't. */
	way: 'image' | 'build' | 'host' | null;
	/** build: cached there; image/host: unknown (null) until a job or a prepare. */
	ready: boolean | null;
	state: 'preparing' | 'ready' | 'failed' | null;
	error: string | null;
	at: string | null;
}

export interface ToolDefinition {
	id: string;
	origin: Origin;
	name: string;
	description: string;
	spec: {
		id: string;
		name: string;
		description: string;
		tags: string[];
		homepage: string;
		image: string | null;
		build: { base: string; install: string; check: string } | null;
		host: { check: string; install: string } | null;
	};
	source_yaml: string;
	version: number;
	used_by: string[];
	recipe_tag: string | null;
	agents: ToolAgentState[];
}

export interface AppNotification {
	id: UUID;
	user_id: UUID;
	project_id: UUID | null;
	kind: string;
	severity: 'info' | 'success' | 'warning' | 'error';
	title: string;
	body: string;
	link: string;
	subject: string;
	payload: Record<string, unknown>;
	read_at: string | null;
	created_at: string;
}

export interface PlaybookSpec {
	id: string;
	name: string;
	schema_version: number;
	description: string;
	tags: string[];
	inputs: PlaybookInputSpec[];
	steps: PlaybookStepSpec[];
	/** Where the visual editor placed each step. */
	layout?: Record<string, { x: number; y: number }>;
}

export interface PlaybookCheck {
	ok: boolean;
	errors: string[];
	/** Normalised (kinds and implied depends_on filled in), when it parses. */
	spec: PlaybookSpec | null;
}

export interface PlaybookDefinition {
	id: string;
	origin: Origin;
	name: string;
	description: string;
	tags: string[];
	spec: PlaybookSpec;
	source_yaml: string;
	version: number;
	created_at: string;
	updated_at: string;
}

export type PlaybookRunStatus = 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface RunSummary {
	run_id: UUID;
	playbook_id: string;
	status: PlaybookRunStatus;
	done: number;
	total: number;
	running: number;
	attention: number;
	failed: number;
	step_task_ids: Record<string, string>;
}

export interface PlaybookRun {
	id: UUID;
	playbook_id: string;
	playbook_name: string;
	project_id: UUID;
	status: PlaybookRunStatus;
	inputs: Record<string, unknown>;
	step_task_ids: Record<string, string>;
	step_results: Record<string, PlaybookStepResult>;
	step_status: Record<string, PlaybookStepStatus>;
	spec_snapshot: PlaybookSpec;
	finished_at: string | null;
	created_at: string;
	/** The run's card on the board. */
	card_id: UUID | null;
	tasks: Task[];
	agent_selector?: AgentSelector;
	route?: string | null;
	/** Started with it on the other agents (run on every agent with some tags). */
	sibling_run_ids?: UUID[];
}

export interface OutputSpec {
	name: string;
	type: string | null;
	parser: string | null;
	/** Path or glob in the job's work directory, as /work/… ({{ work }}/… in YAML); null: stdout. */
	source: string | null;
	/** Parser options (see the Parsers page). */
	options?: Record<string, unknown>;
}

export interface ParserOption {
	name: string;
	kind: 'boolean' | 'number' | 'string' | 'list';
	description: string;
	required: boolean;
	default: unknown;
	example: unknown;
}

export interface ParserInfo {
	name: string;
	type: string;
	description: string;
	options: ParserOption[];
	/** Built-in sample input for trying the parser. */
	sample: string;
	/** Options that suit the sample (e.g. a pattern for the regex parser). */
	sample_options: Record<string, unknown>;
	/** builtin: code in Castor; user: a definition in the library (YAML, no options). */
	origin: Origin;
	title: string;
	source_yaml: string;
	version: number;
	/** Commands with an output that names it. */
	used_by: string[];
}

/** A parser definition tried on some output, without saving it. */
export interface ParserCheck {
	ok: boolean;
	errors: string[];
	type: string | null;
	value: unknown;
	count: number;
}

/** A parser the AI wrote for some output, already run on it. */
export interface ParserDraft {
	yaml: string;
	preview: unknown;
	count: number;
	problems: string[];
	notes: string;
	model: string;
}

/** A parser the AI drafted for a job output its parser couldn't read. */
export interface ParserProposal {
	id: UUID;
	job_id: UUID;
	project_id: UUID;
	output_name: string;
	failed_parser: string;
	failure: string;
	status: 'drafting' | 'ready' | 'failed' | 'applied' | 'dismissed';
	yaml: string;
	preview: unknown;
	count: number;
	problems: string[];
	notes: string;
	model: string;
	applied_by: string;
	saved_as: string;
	/** Drafted on its own, for a playbook step waiting on the output. */
	automatic: boolean;
	/** After keeping it: what happened to the card's command. */
	command_note?: string;
	created_at: string;
	updated_at: string;
}

export interface ParseTestResult {
	type: string;
	value: unknown;
	error: string | null;
	option_errors: Record<string, string>;
	elapsed_ms: number;
}

/** A parsed result of a job; `type` says the shape of `value` (null when `error` is set). */
export interface JobOutput {
	name: string;
	type: string;
	parser: string;
	sources: string[];
	value: unknown;
	error: string | null;
	created_at: string;
}

/** One output compared between two runs (server compare.py). */
export interface OutputChange {
	name: string;
	type: string | null;
	/** new: only in this run; gone: only in the earlier one; error: one side couldn't be read. */
	status: 'same' | 'changed' | 'new' | 'gone' | 'error';
	error: string | null;
	/** The fields records were matched by (null: whole records, or not a list). */
	key: string[] | null;
	added: unknown[];
	removed: unknown[];
	changed: { item: Record<string, unknown>; before: Record<string, unknown>; fields: { field: string; before: unknown; after: unknown }[] }[];
	unchanged: number;
	/** Whole counts, even when the lists above are cut short. */
	counts: ChangeCounts;
	before_count: number | null;
	after_count: number | null;
	before: unknown;
	after: unknown;
}

export interface ChangeCounts {
	added: number;
	removed: number;
	changed: number;
}

export interface JobChangeBase {
	job_id: UUID;
	task_id: UUID;
	card_title: string;
	/** Why it's comparable: card (the same card), step, command, same command line, chosen. */
	how: string;
	status: JobStatus;
	queued_at: string;
}

export interface JobChanges {
	job_id: UUID;
	base: JobChangeBase | null;
	candidates: JobChangeBase[];
	outputs: OutputChange[];
	totals: ChangeCounts;
}

export interface RunChangeBase {
	run_id: UUID;
	card_id: UUID | null;
	status: string;
	created_at: string;
	inputs: Record<string, unknown>;
}

export interface RunChanges {
	run_id: UUID;
	base: RunChangeBase | null;
	candidates: RunChangeBase[];
	steps: { step_id: string; name: string; status: 'same' | 'changed' | 'new' | 'gone'; outputs: OutputChange[]; totals: ChangeCounts }[];
	totals: ChangeCounts;
}

export interface JobDetail extends Job {
	logs: LogChunk[];
	outputs: JobOutput[];
}

export type ArgType = 'string' | 'number' | 'boolean' | 'list' | 'varset' | 'text';

export interface ArgSpec {
	name: string;
	type: ArgType;
	description: string;
	required: boolean;
	default: unknown;
	example: unknown;
	regex: string | null;
	choices: string[] | null;
	separator: string;
	/** varset playbook inputs: the variable kind the chosen set must have. */
	kind?: string | null;
	/** Dropdown options read from a variable set (the server fills them into `choices`). */
	choices_from?: { set: string; field: string } | null;
	/** Rendered as "<flag> <value>" (booleans: "<flag>" when on), or nothing when empty/off. */
	flag?: string | null;
	/** Name of a boolean argument: shown and used only while it is on. */
	show_if?: string | null;
}

/** A variable set a command needs; its template uses {{ name.field }}. */
export interface VarSlot {
	name: string;
	kind: string;
	description: string;
	required: boolean;
}

export type VarFieldType = 'text' | 'number' | 'boolean' | 'host' | 'port' | 'list' | 'secret' | 'file' | 'secret_file';

export interface VarField {
	name: string;
	type: VarFieldType;
	label: string;
	description: string;
	required: boolean;
	default: unknown;
	/** Text: pick one (dropdown). List: pick any (toggles). */
	choices?: string[] | null;
}

export interface VariableKind {
	id: string;
	origin: Origin;
	name: string;
	description: string;
	fields: VarField[];
	set_count: number;
}

export interface VariableSet {
	id: UUID;
	kind_id: string;
	name: string;
	description: string;
	/** Empty: usable in every project. */
	project_ids: UUID[];
	/** Plain fields only. */
	values: Record<string, unknown>;
	/** Secret fields: true when a value is stored (values are never sent). */
	secrets: Record<string, boolean>;
	files: Record<string, { filename: string; size: number }>;
	missing: string[];
	/** A one-off set entered on a card or at run time; not in the library. */
	ephemeral: boolean;
	/** HTTP actions: the most requests made with this set's values ("60/minute"). */
	rate_limit?: string | null;
	created_at: string;
	updated_at: string;
}

/** An HTTP action's request (kind: http; docs/ACTIONS.md). */
export interface HttpRequestSpec {
	method: string;
	url: string;
	query?: Record<string, unknown>;
	headers?: Record<string, string>;
	auth?: { basic?: string[] | null; bearer?: string | null } | null;
	json_body?: unknown;
	form?: Record<string, unknown> | null;
	body?: string | null;
	content_type?: string | null;
	timeout_s?: number;
	save_as?: string | null;
}

export interface CommandSpec {
	id: string;
	name: string;
	description: string;
	tags: string[];
	image: string | null;
	/** A tool from the library (Tools) the command runs with, instead of an image. */
	tool?: string | null;
	container_flags?: string[];
	/** Runs in an interactive terminal (a pty). */
	tty?: boolean;
	/** Runs until stopped (a listener, relay, capture or log tail). */
	service?: ServiceSpec | null;
	args: ArgSpec[];
	vars?: VarSlot[];
	command: string;
	outputs: OutputSpec[];
	/** "http": a request the Castor server makes, not a shell command. */
	kind?: ActionKind;
	request?: HttpRequestSpec | null;
	paginate?: { style: 'cursor' | 'link' | 'offset' | 'page'; items?: string | null } | null;
	batch?: { arg: string; size: number } | null;
	/** A suggested limit for the API, used by cards without their own. */
	rate_limit?: string | null;
	/** kind: mcp: a tool on an MCP server. */
	mcp?: { server: string; tool: string; arguments?: Record<string, unknown> | null; timeout_s?: number } | null;
	/** A person approves each run (actions that change things outside Castor). */
	confirm?: boolean;
	/** A dry run first (argument values over the card's); a person approves the real run after looking at it. */
	preview?: { args: Record<string, unknown>; label?: string; default?: boolean } | null;
	/** How to run again only what failed: rows of `output` matching `where` name it by `field`, into argument `arg`. */
	retry_failed?: { output: string; field: string; where: Record<string, unknown[]>; arg: string; join?: string } | null;
	/** kind: plugin: an action a plugin defines (its manifest's library_actions). */
	plugin?: { id: string; action: string; timeout_minutes?: number } | null;
}

export interface CommandDefinition {
	id: string;
	origin: Origin;
	name: string;
	description: string;
	tags: string[];
	spec: CommandSpec;
	source_yaml: string;
	version: number;
	updated_at: string;
	in_use: boolean;
	/** Board cards that run it, in the projects you can see. */
	card_count: number;
	/** Playbooks with a step that runs it. */
	playbooks: string[];
}

export interface CommandUsage {
	cards: { id: UUID; title: string; project_id: UUID; project_codename: string }[];
	card_count: number;
	playbooks: { id: string; name: string }[];
}

/** 422 detail for invalid command arguments. */
export interface ArgErrors {
	message: string;
	errors: Record<string, string>;
}

/** Where a manual run's output came from: pasted, a comment, a timeline post or a run (its lines [from, to)). */
export interface ManualOrigin {
	from: 'paste' | 'comment' | 'post' | 'job';
	id?: string;
	lines?: [number, number];
	/** Changed after it came from there. */
	edited?: boolean;
}

/** Where output to parse comes from: text, or a comment's, post's or run's. */
export interface ManualSource {
	text?: string;
	comment_id?: UUID;
	post_id?: UUID;
	job_id?: UUID;
	lines?: [number, number];
}

/** A parser that read something from some output. */
export interface ParserCandidate {
	parser: string;
	type: string;
	description: string;
	/** Reads nearly anything (one value per line, the whole text): offered after the others. */
	generic: boolean;
	count: number;
	preview: unknown;
}

export interface ParserTry {
	text: string;
	origin: ManualOrigin;
	/** The card it belongs on, when the source says (a comment's, a run's). */
	task_id: UUID | null;
	project_id: UUID | null;
	candidates: ParserCandidate[];
}

export interface Task {
	/** Run in an interactive terminal (or its library command says so). */
	tty?: boolean;
	/** A shell card: starting it opens a shell on the agent to work in. */
	shell?: boolean;
	/** Runs until stopped (a typed command's own; a library command's `service:` wins). */
	service?: ServiceSpec | null;
	/** HTTP actions: the most requests this card makes ("60/minute"); none: the definition's. */
	rate_limit?: string | null;
	/** Ask before each run: a person approves every job (its definition can demand it too). */
	confirm?: boolean;
	/** Its library command's preview first; null: the definition's default. */
	preview?: boolean | null;
	/** Group ids whose members (and admins) approve its runs; empty: the project's approvers. */
	approvers?: string[];
	/** Chat/webhook alerts for its runs (or, on a run card, the playbook run). */
	alerts?: AlertRules | null;
	id: UUID;
	project_id: UUID;
	column_id: UUID;
	position: number;
	title: string;
	description: string;
	kind: TaskKind;
	command: string;
	/** Library command this card runs; `command` then holds the rendered line. */
	command_ref: string | null;
	command_args: Record<string, unknown>;
	image: string | null;
	tool?: string | null;
	container_flags?: string[];
	agent_selector: AgentSelector;
	/** Its network route: a route id, "none" (direct), or null (the project's default). */
	route?: string | null;
	/** The latest run went to several agents at once (one job each). */
	batch?: BatchSummary | null;
	run_on_move: boolean;
	timeout_s: number | null;
	priority: number;
	tags: string[];
	assignees: string[];
	/** Group ids: everyone in them who can see the card. */
	group_assignees: string[];
	custom_fields: Record<string, unknown>;
	due_at: string | null;
	created_by: UUID | null;
	/** Cards of the project it waits on (ids). */
	waits_on?: UUID[] | null;
	/** Of those, the ones not finished yet: it's blocked while any are. */
	blocked_by?: { id: UUID; title: string }[];
	/** Archived: off the board until restored (it keeps everything). */
	archived_at?: string | null;
	archived_by?: UUID | null;
	playbook_run_id?: UUID | null;
	playbook_step_id?: string | null;
	/** Item cards of a for_each step: the item's position. */
	playbook_item?: number | null;
	depends_on?: string[];
	/** Variable slot → set id. */
	var_bindings?: Record<string, UUID>;
	created_at: string;
	updated_at: string;
	latest_job: Job | null;
	/** Set on a playbook run's card: where the run is (its steps are hidden cards). */
	run?: RunSummary | null;
	/** A subtask: the activity card it's in (it's off the board). */
	parent_id?: UUID | null;
	/** An activity card: how its subtasks are doing. */
	subtasks?: SubtaskSummary | null;
	comment_count: number;
	attachment_count: number;
}

/** An activity card's subtasks: finished means Review, Done, Reported or archived. */
export interface SubtaskSummary {
	total: number;
	done: number;
	running: number;
	failed: number;
	approvals: number;
	next_due: string | null;
	/** Waiting their turn in a Run all with a limit, and that limit. */
	queued?: number;
	at_once?: number | null;
}

export interface Board {
	project: Project;
	columns: Column[];
	tasks: Task[];
}

export interface Comment {
	id: UUID;
	task_id: UUID;
	author_id: UUID | null;
	author_name: string;
	author_avatar?: string | null;
	body: string;
	/** Ids of the people it @mentions. */
	mentions: string[];
	created_at: string;
	updated_at: string;
	/** Set when the body was changed after posting. */
	edited_at: string | null;
	/** 'mcp': written (or last edited) through an AI assistant. */
	via?: string | null;
	reactions?: Reaction[];
}

/** An emoji people reacted with, and who. `emoji` is Unicode, or ":name:" for a custom one. */
export interface Reaction {
	emoji: string;
	count: number;
	user_ids: string[];
	names: string[];
}

export interface CustomEmoji {
	name: string;
	url: string;
	created_at: string | null;
}

/** A file in a project's Files view: an attachment with where it came from. */
export type FileCategory = 'image' | 'text' | 'data' | 'document' | 'archive' | 'other';
export type FileSource = 'upload' | 'artifact' | 'snapshot' | 'project';
export interface ProjectFile {
	id: UUID;
	filename: string;
	content_type: string;
	size: number;
	created_at: string;
	category: FileCategory;
	source: FileSource;
	kind: string;
	/** The card it's attached to (a step's own card, for a playbook step). */
	task_id: UUID | null;
	/** The card on the board it belongs to (the run's card, for a step); null: a note or post. */
	card_id: UUID | null;
	card_title: string | null;
	run_id: UUID | null;
	run_name: string | null;
	run_started: string | null;
	step: string | null;
	job_id: UUID | null;
	agent_id: UUID | null;
	agent_name: string | null;
	uploader: string | null;
}
export interface FileFacet {
	value: string;
	label: string;
	count: number;
	when?: string | null;
}
export interface FileFilter {
	category?: string;
	source?: string;
	card?: string;
	run?: string;
	agent?: string;
	since?: string;
	until?: string;
	q?: string;
	tz?: string;
}
export interface FileList {
	items: ProjectFile[];
	total: number;
	total_size: number;
	everything: number;
	facets: Record<'category' | 'source' | 'card' | 'run' | 'agent', FileFacet[]>;
}

export interface Attachment {
	id: UUID;
	project_id: UUID;
	task_id: UUID | null;
	job_id: UUID | null;
	kind: 'file' | 'screenshot' | 'artifact';
	filename: string;
	content_type: string;
	size: number;
	/** A terminal snapshot's recipe (lib/snapshot.ts SnapshotRecipe): opens again to be changed. */
	snapshot?: Record<string, unknown> | null;
	created_at: string;
}

export interface Activity {
	id: number;
	project_id: UUID | null;
	task_id: UUID | null;
	actor_type: 'user' | 'agent' | 'system';
	actor_id: string | null;
	actor_name: string;
	type: string;
	message: string;
	payload: Record<string, unknown>;
	created_at: string;
}

export type AgentStatus = 'idle' | 'busy' | 'offline';

/** A per-agent credential; unbound (agent_id null) until an agent enrolls with it. */
export interface AgentToken {
	id: UUID;
	label: string;
	/** The token's first characters, to recognise it. */
	prefix: string;
	tags: string[];
	/** Given to the agent when it enrolls; null: any project. */
	project_ids?: UUID[] | null;
	agent_id: UUID | null;
	agent_name: string | null;
	created_at: string;
	last_used_at: string | null;
	rotated_at: string | null;
	revoked_at: string | null;
}

/** A personal API token: acts as its owner, narrowed to its scopes and projects. */
export interface ApiToken {
	id: UUID;
	name: string;
	/** The token's first characters, to recognise it. */
	prefix: string;
	scopes: string[];
	/** Projects it's limited to (ids); null: every project its owner can see. */
	project_ids: string[] | null;
	projects: string[];
	user: UserBrief | null;
	created_at: string;
	expires_at: string | null;
	last_used_at: string | null;
	last_used_ip: string;
	revoked_at: string | null;
}

export interface ApiScope {
	name: string;
	label: string;
	description: string;
	group: string;
	/** The least role that can use it. */
	role: UserRole;
}

/** Where a card or a playbook run's steps go: any agent ({}), one agent, any one agent with
 *  the tags, or (all) every connected agent with them. */
export interface AgentSelector {
	agent_id?: UUID;
	tags?: string[];
	all?: boolean;
}

export interface BatchSummary {
	total: number;
	active: number;
	succeeded: number;
	failed: number;
	status: 'running' | 'succeeded' | 'failed';
	job_ids: UUID[];
}

export interface Agent {
	id: UUID;
	name: string;
	hostname: string;
	os: string;
	username: string;
	version: string;
	capabilities: { runtimes?: string[]; default_image?: string; /** Sends HTTP actions' requests from its network. */ http?: boolean; /** Runs stdio MCP servers. */ mcp_stdio?: boolean;
		/** Network routes: a route box (it has a container runtime), ssh and proxychains on its host. */
		routes?: { box?: boolean; ssh?: boolean; proxychains?: boolean } };
	tags: string[];
	/** The projects whose jobs it may run; null: any project (an empty list: none). */
	project_ids?: UUID[] | null;
	/** Who may run work on it (admins always may); null: everyone. */
	people?: AgentPeople | null;
	/** Its network segment ("VLAN 20 / user LAN"): where its runs look from. */
	segment?: string;
	/** Its network route (admins): everything it runs goes that way. */
	route?: string | null;
	max_concurrency: number;
	status: AgentStatus;
	last_seen_at: string | null;
	created_at: string;
	running_jobs: number;
	connected: boolean;
	/** Set for an SSH host Castor connects to, rather than an agent that dials in. */
	ssh_host_id?: UUID | null;
	/** A machine a plugin's agent type reaches: the plugin, the type, its id in that system. */
	plugin?: { id: string; type: string; machine: string } | null;
	/** Whether that system answered when last asked. */
	plugin_status?: { ok: boolean | null; message: string; checked_at: string | null } | null;
}

/** People and groups (by id) an agent's work is for. */
export interface AgentPeople {
	users: UUID[];
	groups: UUID[];
}

/** An agent type a plugin adds (Salt minions…): its machines can become agents. */
export interface PluginAgentType {
	plugin: { id: string; name: string; enabled: boolean; icon_url: string | null };
	name: string;
	label: string;
	description: string;
	icon: string;
	containers: boolean;
	/** How many of its machines are agents. */
	agents: number;
	status: { ok: boolean | null; message: string; checked_at: string | null; machines?: number | null };
}

export interface PluginMachine {
	id: string;
	name: string;
	hostname: string;
	os: string;
	tags: string[];
	facts: Record<string, string | number | boolean>;
	/** The agent it already is. */
	agent_id: UUID | null;
}

export type SshHostState = 'connecting' | 'connected' | 'error' | 'host_key_changed' | 'disabled';

export type HopKind = 'ssh' | 'socks5' | 'socks4' | 'http';
export type RouteMethod = 'native' | 'env' | 'hooked' | 'transparent' | 'proxy';

/** One hop of a network route, as Castor shows it: secrets never come back. */
export interface RouteHop {
	id: string;
	kind: HopKind;
	host: string;
	port: number;
	username: string;
	label: string;
	auth: 'none' | 'password' | 'key';
	has_secret: boolean;
	/** A key pair's public half (SSH, key auth): goes in authorized_keys on that host. */
	public_key: string;
	host_key: string | null;
	host_key_fingerprint: string | null;
	/** A different key it showed: the route stops at this hop until someone accepts it. */
	host_key_pending: string | null;
	host_key_pending_fingerprint: string | null;
}

/** A hop as it's sent: secrets are write-only (left out: kept). */
export interface RouteHopIn {
	id?: string;
	kind: HopKind;
	host: string;
	port?: number | null;
	username?: string;
	auth?: 'none' | 'password' | 'key';
	password?: string;
	private_key?: string;
	passphrase?: string;
	generate_key?: boolean;
	host_key?: string | null;
	label?: string;
}

export interface RouteHopResult {
	hop_id?: string | null;
	index: number;
	/** null: not reached (a hop before it broke). */
	ok: boolean | null;
	ms?: number;
	error?: string;
}

export interface RouteTest {
	at: number;
	agent_id: UUID;
	agent_name: string;
	target: string | null;
	error: string | null;
	ok: boolean;
	hops: RouteHopResult[];
	target_result: { ok: boolean; ms?: number; error?: string; hop?: number | null } | null;
}

/** Where a route is up right now. */
export interface RouteLive {
	agent_id: UUID;
	state: 'starting' | 'up' | 'broken' | 'error' | 'down';
	mode?: 'box' | 'local';
	jobs?: number;
	broken?: { index: number | null; error: string } | null;
	error?: string | null;
	hops?: Record<string, { state: string; error?: string | null; ms?: number | null }>;
	at?: number;
}

export interface NetworkRoute {
	id: UUID;
	name: string;
	description: string;
	tags: string[];
	/** Empty: every project. */
	project_ids: UUID[];
	hops: RouteHop[];
	/** remote: names resolved at the far end; local: on the agent. */
	dns: 'remote' | 'local';
	/** Nothing leaves except through the route (container jobs only). */
	strict: boolean;
	segment: string;
	/** The agents it works from (its first hop is only reachable from some); null: every agent. */
	agents: RouteAgents | null;
	/** agent → SSH ops@jump:22 → SOCKS5 10.0.0.5:1080 → targets */
	label: string;
	last_test: RouteTest | null;
	pending_keys: number;
	live: RouteLive[];
	created_by: UUID | null;
	created_at: string | null;
	updated_at: string | null;
}

/** These agents, and any agent with one of these tags. */
export interface RouteAgents {
	ids: UUID[];
	tags: string[];
}

export interface NetworkRouteIn {
	name: string;
	description?: string;
	tags?: string[];
	project_ids?: UUID[];
	hops: RouteHopIn[];
	dns?: 'remote' | 'local';
	strict?: boolean;
	segment?: string;
	/** null: every agent again. */
	agents?: RouteAgents | null;
}

export interface RouteUsage {
	cards: { id: UUID; title: string; project_id: UUID }[];
	card_count: number;
	projects: { id: UUID; codename: string }[];
	agents: { id: UUID; name: string }[];
	runs: number;
	summary: string;
}

export interface RoutePlan {
	route: { id: UUID; name: string; label: string; strict: boolean; dns: string } | null;
	container: { ways?: RouteMethod[]; error?: string } | null;
	host: { ways?: RouteMethod[]; error?: string } | null;
	/** host: a shell with no image, in the agent's own shell. */
	runs_in?: 'container' | 'either' | 'host';
}

export interface JobRoute {
	id: UUID;
	name: string;
	label: string;
	dns: string;
	strict: boolean;
	segment: string;
	method?: RouteMethod | '';
	hops: { kind: HopKind; host: string; port: number; username: string }[];
	via?: UUID[];
}

export interface SshHost {
	id: UUID;
	agent_id: UUID;
	name: string;
	/** An address, or a Host alias from the SSH config. */
	host: string;
	/** Null (port) or empty (username): from the SSH config. */
	port: number | null;
	username: string;
	workdir: string;
	network: string;
	allow_host: boolean;
	allow_host_install: boolean;
	enabled: boolean;
	tags: string[];
	max_concurrency: number;
	/** The projects whose jobs it may run; null: any project. */
	project_ids?: UUID[] | null;
	/** How the SSH config reaches it: each hop as user@host:port, the host itself last. */
	route: string[];
	route_error: string | null;
	/** Jump hosts' key fingerprints by hop, trusted and waiting to be accepted. */
	jump_host_keys: Record<string, string | null>;
	jump_host_keys_pending: Record<string, string | null>;
	/** Goes in the account's ~/.ssh/authorized_keys. */
	public_key: string;
	key_fingerprint: string | null;
	host_key_fingerprint: string | null;
	/** A different key the host presented, waiting to be accepted. */
	host_key_pending_fingerprint: string | null;
	state: SshHostState;
	error: string | null;
	connected: boolean;
}

/** The SSH config (ssh_config format) SSH hosts are reached with. */
export interface SshConfig {
	text: string;
	errors: string[];
	warnings: string[];
	/** Each SSH host's route with this config, by name, or why it has none. */
	routes: Record<string, string[]>;
	route_errors: Record<string, string>;
}

/** An Ansible inventory: its text (INI, YAML, ansible-inventory --list JSON), or a run's output that read one. */
export interface InventorySource {
	inventory?: string;
	job_id?: UUID;
	output?: string;
}
export interface InventoryHost {
	name: string;
	agent_name: string;
	host: string;
	port: number | null;
	user: string;
	groups: string[];
	/** Why it can't be added (a WinRM host, a templated address). */
	skip: string | null;
	exists: boolean;
}
export interface InventoryImport {
	names: string[];
	prefix?: string;
	username?: string;
	tags?: string[];
	groups_as_tags?: boolean;
	max_concurrency?: number;
	project_ids?: UUID[] | null;
	generate_key?: boolean;
	private_key?: string;
	passphrase?: string;
}

export interface SshHostIn {
	name: string;
	host: string;
	port: number | null;
	username: string;
	workdir: string;
	network: string;
	allow_host: boolean;
	allow_host_install: boolean;
	enabled: boolean;
	tags: string[];
	max_concurrency: number;
	project_ids?: UUID[] | null;
	generate_key?: boolean;
	private_key?: string;
	passphrase?: string;
}

export interface CardRef {
	id: UUID;
	title: string;
	column: string;
	/** Done, reported or archived. */
	finished: boolean;
	archived: boolean;
}

export interface CardDependencies {
	waits_on: CardRef[];
	blocks: CardRef[];
}

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string,
		/** The response's `detail` when it is an object (e.g. per-argument errors). */
		public detail: unknown = null
	) {
		super(message);
	}
}

type Fetch = typeof fetch;

async function request<T>(
	fetchFn: Fetch,
	method: string,
	path: string,
	body?: unknown,
	init: RequestInit = {}
): Promise<T> {
	const headers = new Headers(init.headers);
	let payload: BodyInit | undefined;
	if (body instanceof FormData) payload = body;
	else if (body !== undefined) {
		headers.set('content-type', 'application/json');
		payload = JSON.stringify(body);
	}
	const res = await fetchFn(`/api${path}`, { ...init, method, headers, body: payload, credentials: 'same-origin' });
	if (!res.ok) {
		let message = res.statusText;
		let detail: unknown = null;
		try {
			const data = await res.json();
			detail = data.detail ?? null;
			message =
				typeof data.detail === 'string'
					? data.detail
					: typeof data.detail?.message === 'string'
						? data.detail.message
						: JSON.stringify(data.detail ?? data);
		} catch {
			/* no body */
		}
		throw new ApiError(res.status, message, detail);
	}
	if (res.status === 204) return undefined as T;
	return (await res.json()) as T;
}

/** Create an API client bound to a fetch implementation (pass SvelteKit's `fetch` in load functions). */
export function api(fetchFn: Fetch = fetch) {
	const get = <T>(path: string) => request<T>(fetchFn, 'GET', path);
	const post = <T>(path: string, body?: unknown) => request<T>(fetchFn, 'POST', path, body);
	const patch = <T>(path: string, body?: unknown) => request<T>(fetchFn, 'PATCH', path, body);
	const del = (path: string) => request<void>(fetchFn, 'DELETE', path);

	return {
		auth: {
			login: (username: string, password: string) =>
				post<{ token: string; user: User }>('/auth/login', { username, password }),
			logout: () => post<void>('/auth/logout'),
			me: () => get<User>('/auth/me'),
			updateMe: (body: { display_name?: string; theme_seed?: string; theme?: string | null; companion?: boolean; companion_seat?: number }) => patch<User>('/auth/me', body),
			/** Your own companion picture (only you see it). */
			uploadCompanion: (file: File) => {
				const form = new FormData();
				form.append('file', file);
				return post<User>('/auth/me/companion', form);
			},
			/** Back to the built-in companion. */
			resetCompanion: () => request<User>(fetchFn, 'DELETE', '/auth/me/companion'),
			changePassword: (current_password: string, new_password: string) =>
				post<void>('/auth/password', { current_password, new_password }),
			/** What the sign-in page offers: providers to sign in with, and whether passwords work. */
			signInOptions: () => get<SignInOptions>('/auth/sso')
		},
		groups: {
			list: () => get<Group[]>('/groups'),
			get: (id: UUID) => get<GroupDetail>(`/groups/${id}`),
			create: (body: GroupIn) => post<GroupDetail>('/groups', body),
			update: (id: UUID, body: GroupIn) => request<GroupDetail>(fetchFn, 'PUT', `/groups/${id}`, body),
			setMembers: (id: UUID, userIds: UUID[]) => request<GroupDetail>(fetchFn, 'PUT', `/groups/${id}/members`, userIds),
			remove: (id: UUID) => del(`/groups/${id}`)
		},
		sso: {
			list: () => get<SsoProvider[]>('/sso-providers'),
			create: (body: SsoProviderIn) => post<SsoProvider>('/sso-providers', body),
			update: (id: string, body: SsoProviderIn) => request<SsoProvider>(fetchFn, 'PUT', `/sso-providers/${id}`, body),
			remove: (id: string) => del(`/sso-providers/${id}`),
			test: (issuer: string) => post<{ ok: boolean; error: string | null; issuer: string | null; authorization_endpoint: string | null }>('/sso-providers/test', { issuer }),
			/** Read a SAML identity provider's metadata, from its URL or pasted, to fill in a provider. */
			readMetadata: (body: { url?: string; xml?: string; entity_id?: string }) => post<SamlMetadata>('/sso-providers/saml/metadata', body),
			/** Its logo: the square icon or horizontal wordmark; `dark` for dark themes. */
			uploadLogo: (id: string, file: File, variant: 'light' | 'dark' = 'light') => {
				const form = new FormData();
				form.append('file', file);
				return request<SsoProvider>(fetchFn, 'PUT', `/sso-providers/${id}/logo?variant=${variant}`, form);
			},
			removeLogo: (id: string, variant: 'light' | 'dark' = 'light') => request<SsoProvider>(fetchFn, 'DELETE', `/sso-providers/${id}/logo?variant=${variant}`),
			/** The buttons' order on the sign-in page. */
			order: (ids: string[]) => post<void>('/sso-providers/order', { ids })
		},
		users: {
			list: () => get<User[]>('/users'),
			directory: () => get<UserBrief[]>('/users/directory'),
			create: (body: { username: string; display_name?: string; role: UserRole; password: string; email?: string; all_projects?: boolean }) =>
				post<User>('/users', body),
			update: (id: UUID, body: { display_name?: string; role?: UserRole; disabled?: boolean; password?: string; email?: string }) =>
				patch<User>(`/users/${id}`, body),
			/** For good: their sign-ins, tokens and memberships go; their work stays, by a deleted user. */
			remove: (id: UUID) => del(`/users/${id}`),
			setAvatar: (id: UUID, body: { kind: AvatarKind; url?: string; gravatar_email?: string }) =>
				request<User>(fetchFn, 'PUT', `/users/${id}/avatar`, body),
			uploadAvatar: (id: UUID, file: File) => {
				const form = new FormData();
				form.append('file', file);
				return post<User>(`/users/${id}/avatar/upload`, form);
			}
		},
		clients: {
			list: () => get<Client[]>('/clients'),
			create: (body: { name: string; notes?: string }) => post<Client>('/clients', body),
			/** Its logo on its projects' exports (`dark`: for dark themes). */
			uploadLogo: (id: UUID, file: File, variant: 'light' | 'dark' = 'light') => {
				const form = new FormData();
				form.append('file', file);
				return request<Client>(fetchFn, 'PUT', `/clients/${id}/logo?variant=${variant}`, form);
			},
			removeLogo: (id: UUID, variant: 'light' | 'dark' = 'light') => request<Client>(fetchFn, 'DELETE', `/clients/${id}/logo?variant=${variant}`)
		},
		branding: {
			/** Public: the sign-in page reads it too. */
			get: () => get<Branding>('/branding'),
			uploadLogo: (kind: BrandLogo, file: File) => {
				const form = new FormData();
				form.append('file', file);
				return request<Branding>(fetchFn, 'PUT', `/branding/logo/${kind}`, form);
			},
			removeLogo: (kind: BrandLogo) => request<Branding>(fetchFn, 'DELETE', `/branding/logo/${kind}`)
		},
		projects: {
			members: (id: UUID) => get<UserBrief[]>(`/projects/${id}/members`),
			/** Everyone who can see the project (members and admins): assignees, @mentions. */
			people: (id: UUID) => get<UserBrief[]>(`/projects/${id}/people`),
			setMembers: (id: UUID, userIds: UUID[]) => request<UserBrief[]>(fetchFn, 'PUT', `/projects/${id}/members`, userIds),
			/** The groups the project is shared with (everyone in them can see it). */
			groups: (id: UUID) => get<Group[]>(`/projects/${id}/groups`),
			setGroups: (id: UUID, groupIds: UUID[]) => request<Group[]>(fetchFn, 'PUT', `/projects/${id}/groups`, groupIds),
			list: () => get<ProjectSummary[]>('/projects'),
			get: (id: UUID) => get<Project>(`/projects/${id}`),
			create: (body: Partial<Project> & { codename: string; name: string }) =>
				post<Project>('/projects', body),
			update: (id: UUID, body: Partial<Project>) => patch<Project>(`/projects/${id}`, body),
			remove: (id: UUID) => del(`/projects/${id}`),
			board: (id: UUID) => get<Board>(`/projects/${id}/board`),
			/** Archived cards, most recently archived first. */
			archived: (id: UUID, q = '', offset = 0) =>
				get<{ items: Task[]; total: number }>(`/projects/${id}/archived?${new URLSearchParams({ q, offset: String(offset), limit: '50' })}`),
			/** Archive every card in a column, except running ones. */
			archiveColumn: (id: UUID, columnId: UUID) => post<{ archived: number; skipped: string[] }>(`/projects/${id}/columns/${columnId}/archive`),
			activity: (id: UUID, limit = 50) => get<Activity[]>(`/projects/${id}/activity?limit=${limit}`),
			createColumn: (id: UUID, body: Partial<Column> & { name: string }) =>
				post<Column>(`/projects/${id}/columns`, body),
			updateColumn: (id: UUID, columnId: UUID, body: Partial<Column>) =>
				patch<Column>(`/projects/${id}/columns/${columnId}`, body),
			removeColumn: (id: UUID, columnId: UUID) => del(`/projects/${id}/columns/${columnId}`),
			createTask: (id: UUID, body: Partial<Task> & { title: string }) =>
				post<Task>(`/projects/${id}/tasks`, body),
			/** A new activity card holding these cards as its subtasks (column: where most of them are). */
			consolidate: (id: UUID, body: { title: string; description?: string; task_ids: UUID[]; column_id?: UUID }) =>
				post<Task>(`/projects/${id}/consolidate`, body)
		},
		tasks: {
			/** A manual card's own AI summary (from its description and comments). */
			summary: (id: UUID) => get<AiSummary | null>(`/tasks/${id}/summary`),
			summarize: (id: UUID) => post<AiSummary>(`/tasks/${id}/summary`),
			get: (id: UUID) => get<Task>(`/tasks/${id}`),
			update: (id: UUID, body: Partial<Task>) => patch<Task>(`/tasks/${id}`, body),
			remove: (id: UUID) => del(`/tasks/${id}`),
			/** Off the board, keeping everything; not while it's running. */
			archive: (id: UUID) => post<Task>(`/tasks/${id}/archive`),
			/** An activity card's subtasks, in order. */
			subtasks: (id: UUID, archived = false) => get<Task[]>(`/tasks/${id}/subtasks${archived ? '?archived=true' : ''}`),
			/** Put existing cards into this one, after its subtasks (all or nothing). */
			addSubtasks: (id: UUID, taskIds: UUID[]) => post<Task[]>(`/tasks/${id}/subtasks`, { task_ids: taskIds }),
			orderSubtasks: (id: UUID, taskIds: UUID[]) => post<Task[]>(`/tasks/${id}/subtasks/order`, { task_ids: taskIds }),
			/** Run every command subtask that isn't finished or running. */
			/** atOnce: how many run together, the rest starting as others end (1: one after another). */
			runSubtasks: (id: UUID, force = false, atOnce: number | null = null) =>
				post<{ started: UUID[]; skipped: { id: UUID; title: string; reason: string }[]; queued: number }>(`/tasks/${id}/subtasks/run`, { force, at_once: atOnce }),
			/** Stop a Run all with a limit from starting more. */
			stopSubtasks: (id: UUID) => post<{ not_started: number }>(`/tasks/${id}/subtasks/stop`),
			/** One subtask per target, each running the library command with the target in targetArg. */
			subtasksForTargets: (id: UUID, body: { command_ref: string; target_arg: string; targets: unknown; args?: Record<string, unknown>; title?: string; var_bindings?: Record<string, UUID> }) =>
				post<Task[]>(`/tasks/${id}/subtasks/many`, body),
			/** The subtasks as a playbook draft, and the ones a step can't be. */
			subtasksPlaybook: (id: UUID) => get<{ yaml: string; left_out: string[] }>(`/tasks/${id}/subtasks/playbook`),
			/** Make a subtask its own card on the board again. */
			release: (id: UUID) => post<Task>(`/tasks/${id}/release`),
			/** Back on the board, in the column it was in. */
			restore: (id: UUID) => post<Task>(`/tasks/${id}/restore`),
			/** A copy at the top of To Do; comments, files and finished runs only if asked. */
			duplicate: (id: UUID, body: { assignees?: boolean; comments?: boolean; attachments?: boolean; output?: boolean }) =>
				post<Task>(`/tasks/${id}/duplicate`, body),
			/** force: start it although cards it waits on aren't finished (else a 409 with blocked_by). */
			move: (id: UUID, column_id: UUID, position: number, force = false) =>
				post<Task>(`/tasks/${id}/move`, { column_id, position, ...(force ? { force } : {}) }),
			run: (id: UUID, force = false) => post<Job>(`/tasks/${id}/run`, force ? { force } : undefined),
			/** Bring output into the card as a manual run, read with `parser` (or unread; `ai` drafts a parser for it). */
			manualRun: (id: UUID, body: ManualSource & { parser?: string | null; options?: Record<string, unknown>; ai?: boolean }) =>
				post<Job>(`/tasks/${id}/manual-runs`, body),
			/** What it waits on and which cards wait on it. */
			dependencies: (id: UUID) => get<CardDependencies>(`/tasks/${id}/dependencies`),
			jobs: (id: UUID) => get<Job[]>(`/tasks/${id}/jobs`),
			activity: (id: UUID) => get<Activity[]>(`/tasks/${id}/activity`),
			comments: (id: UUID) => get<Comment[]>(`/tasks/${id}/comments`),
			addComment: (id: UUID, body: string) => post<Comment>(`/tasks/${id}/comments`, { body }),
			updateComment: (id: UUID, commentId: UUID, body: string) =>
				patch<Comment>(`/tasks/${id}/comments/${commentId}`, { body }),
			removeComment: (id: UUID, commentId: UUID) => del(`/tasks/${id}/comments/${commentId}`),
			/** To another card of the project, or (null) out to its timeline as a post. */
			moveComment: (id: UUID, commentId: UUID, toTaskId: UUID | null) =>
				post<MoveResult>(`/tasks/${id}/comments/${commentId}/move`, { to_task_id: toTaskId }),
			attachments: (id: UUID) => get<Attachment[]>(`/tasks/${id}/attachments`),
			/** `snapshot`: a terminal snapshot's recipe (JSON) and the job it shows. */
			upload: (id: UUID, file: File, kind?: string, snapshot?: { snapshot: string; job_id?: UUID | null }) => {
				const form = new FormData();
				form.append('file', file);
				if (kind) form.append('kind', kind);
				if (snapshot) {
					form.append('snapshot', snapshot.snapshot);
					if (snapshot.job_id) form.append('job_id', snapshot.job_id);
				}
				return post<Attachment>(`/tasks/${id}/attachments`, form);
			}
		},
		attachments: {
			remove: (id: UUID) => del(`/attachments/${id}`),
			/** Save a changed terminal snapshot in place (the same attachment, a new picture and recipe). */
			replaceSnapshot: (id: UUID, file: File, snapshot: string) => {
				const form = new FormData();
				form.append('file', file);
				form.append('snapshot', snapshot);
				return request<Attachment>(fetchFn, 'PUT', `/attachments/${id}`, form);
			},
			url: (id: UUID, inline = false) => `/api/attachments/${id}/download${inline ? '?inline=true' : ''}`,
			/** A small WebP of a picture (160, 360 or 720 wide); `v` changes when the picture does. */
			thumbnail: (id: UUID, size = 360, v?: string | number) => `/api/attachments/${id}/thumbnail?size=${size}${v !== undefined ? `&v=${v}` : ''}`
		},
		files: {
			/** Every file in a project, with where it came from; facets count each filter's values. */
			list: (projectId: UUID, filter: FileFilter & { sort?: string; limit?: number; offset?: number } = {}) => {
				const q = new URLSearchParams();
				for (const [k, v] of Object.entries(filter)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
				return get<FileList>(`/projects/${projectId}/files?${q}`);
			},
			/** A zip of these files, or of every file matching the filter, a folder per card. */
			zip: async (projectId: UUID, body: { ids?: UUID[]; filter?: FileFilter }) => {
				const res = await fetchFn(`/api/projects/${projectId}/files/zip`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(body)
				});
				if (!res.ok) {
					const detail = await res.json().catch(() => null);
					throw new ApiError(res.status, typeof detail?.detail === 'string' ? detail.detail : `The download failed (${res.status})`);
				}
				const name = /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'files.zip';
				return { blob: await res.blob(), name };
			}
		},
		jobs: {
			list: (status?: JobStatus) => get<Job[]>(`/jobs${status ? `?status=${status}` : ''}`),
			get: (id: UUID, afterSeq = -1) => get<JobDetail>(`/jobs/${id}?after_seq=${afterSeq}`),
			cancel: (id: UUID) => post<Job>(`/jobs/${id}/cancel`),
			/** A service: its stop signal, a wait for it to exit and free its ports, then a kill; it ends as done. */
			stop: (id: UUID, restart = false) => post<Job>(`/jobs/${id}/stop`, { restart }),
			/** A run that waits for approval: let it go, or reject it (cancelled, with the reason). */
			approve: (id: UUID) => post<Job>(`/jobs/${id}/approve`),
			reject: (id: UUID, reason = '') => post<Job>(`/jobs/${id}/reject`, { reason }),
			/** What retrying only what failed would cover (404: its command doesn't say). */
			retryPlan: (id: UUID) => get<{ arg: string; values: string[] }>(`/jobs/${id}/retry-failed`),
			/** Run the card again with only what failed in this run. */
			retryFailed: (id: UUID) => post<Job>(`/jobs/${id}/retry-failed`),
			summary: (id: UUID) => get<AiSummary | null>(`/jobs/${id}/summary`),
			summarize: (id: UUID) => post<AiSummary>(`/jobs/${id}/summary`),
			artifacts: (id: UUID) => get<Attachment[]>(`/jobs/${id}/artifacts`),
			outputs: (id: UUID) => get<JobOutput[]>(`/jobs/${id}/outputs`),
			parse: (id: UUID) => post<JobOutput[]>(`/jobs/${id}/outputs/parse`),
			/** What changed in its results since an earlier run (`base`: which one; default the one before it). */
			changes: (id: UUID, base?: UUID | null) => get<JobChanges>(`/jobs/${id}/changes${base ? `?base=${base}` : ''}`),
			/** What an output's parser read (its files or stdout), to write a parser against. */
			outputInput: (id: UUID, name: string) =>
				get<{ text: string; sources: string[]; truncated: boolean; parser: string; type: string; error: string | null }>(
					`/jobs/${id}/outputs/${encodeURIComponent(name)}/input`
				),
			parserProposals: (id: UUID) => get<ParserProposal[]>(`/jobs/${id}/parser-proposals`),
			draftParser: (id: UUID, name: string) => post<ParserProposal>(`/jobs/${id}/outputs/${encodeURIComponent(name)}/parser-proposal`)
		},
		parserProposals: {
			/** With `saveAs`, keep it in the library; `useInCommand` also points the card's command (if yours) at it. */
			apply: (id: UUID, saveAs?: string, useInCommand = false) =>
				post<ParserProposal>(`/parser-proposals/${id}/apply`, { save_as: saveAs || null, use_in_command: useInCommand }),
			dismiss: (id: UUID) => post<ParserProposal>(`/parser-proposals/${id}/dismiss`)
		},
		parsers: {
			list: () => get<ParserInfo[]>('/parsers'),
			get: (name: string) => get<ParserInfo>(`/parsers/${encodeURIComponent(name)}`),
			test: (name: string, input: string, options: Record<string, unknown>) =>
				post<ParseTestResult>(`/parsers/${encodeURIComponent(name)}/test`, { input, options }),
			/** Every parser that reads something from the output (its text, from its source), best first. */
			tryAll: (source: ManualSource) => post<ParserTry>('/parsers/try', source),
			create: (yaml: string) => post<ParserInfo>('/parsers', { yaml }),
			update: (name: string, yaml: string) => request<ParserInfo>(fetchFn, 'PUT', `/parsers/${encodeURIComponent(name)}`, { yaml }),
			remove: (name: string) => del(`/parsers/${encodeURIComponent(name)}`),
			/** Check a definition and run it on `input` (or its own sample), without saving. */
			validate: (yaml: string, input?: string) => post<ParserCheck>('/parsers/validate', { yaml, input: input ?? null }),
			draft: (body: { sample: string; type?: string | null; hint?: string; current?: string }) => post<ParserDraft>('/parsers/draft', body),
			/** What a definition can say (formats, output types and their fields, limits), from the server. */
			reference: () =>
				get<{
					formats: string[];
					types: { type: string; fields: { name: string; kind: string; required: boolean }[]; free: boolean }[];
					field_types: string[];
					limits: { regex_seconds: number; js_seconds: number; js_memory_mb: number; records: number; test_input_mb: number };
				}>('/parsers/reference')
		},
		playbooks: {
			list: () => get<PlaybookDefinition[]>('/playbooks'),
			get: (id: string) => get<PlaybookDefinition>(`/playbooks/${id}`),
			create: (yaml: string) => post<PlaybookDefinition>('/playbooks', { yaml }),
			update: (id: string, yaml: string) =>
				request<PlaybookDefinition>(fetchFn, 'PUT', `/playbooks/${id}`, { yaml }),
			remove: (id: string) => del(`/playbooks/${id}`),
			run: (id: string, projectId: UUID, inputs: Record<string, unknown> = {}, alerts: AlertRules | null = null, agentSelector: AgentSelector = {},
				route: string | null = null) =>
				post<PlaybookRun>(`/playbooks/${id}/run`, { project_id: projectId, inputs, agent_selector: agentSelector, ...(alerts ? { alerts } : {}),
					...(route ? { route } : {}) }),
			validate: (yaml: string) => post<PlaybookCheck>('/playbooks/validate', { yaml }),
			/** A new activity whose subtasks are the playbook's command steps; nothing starts. */
			activity: (id: string, projectId: UUID, inputs: Record<string, unknown>) =>
				post<{ task: Task; left_out: string[] }>(`/playbooks/${id}/activity`, { project_id: projectId, inputs }),
			/** The editor's spec as YAML, validated (YAML is returned even when invalid). */
			toYaml: (spec: PlaybookSpec) => post<PlaybookCheck & { yaml: string }>('/playbooks/to-yaml', { spec })
		},
		playbookRuns: {
			/** What changed in its results, step by step, since an earlier run of the playbook. */
			changes: (id: UUID, base?: UUID | null) => get<RunChanges>(`/playbook-runs/${id}/changes${base ? `?base=${base}` : ''}`),
			summary: (id: UUID) => get<AiSummary | null>(`/playbook-runs/${id}/summary`),
			summarize: (id: UUID) => post<AiSummary>(`/playbook-runs/${id}/summary`),
			list: (params?: { project_id?: string; playbook_id?: string; limit?: number }) => {
				const q = new URLSearchParams();
				if (params?.project_id) q.set('project_id', params.project_id);
				if (params?.playbook_id) q.set('playbook_id', params.playbook_id);
				if (params?.limit) q.set('limit', String(params.limit));
				const qs = q.toString();
				return get<PlaybookRun[]>(`/playbook-runs${qs ? `?${qs}` : ''}`);
			},
			get: (id: UUID) => get<PlaybookRun>(`/playbook-runs/${id}`),
			cancel: (id: UUID) => post<PlaybookRun>(`/playbook-runs/${id}/cancel`),
			resolve: (id: UUID, stepId: string, action: ResolveAction, note = '') =>
				post<PlaybookRun>(`/playbook-runs/${id}/steps/${stepId}/resolve`, { action, note }),
			/** Ask the AI resolver about a paused step (it only suggests). */
			aiSuggest: (id: UUID, stepId: string) => post<AiSuggestion>(`/playbook-runs/${id}/steps/${stepId}/ai/suggest`),
			/** Do what the AI suggested, as you. */
			aiApply: (id: UUID, stepId: string) => post<PlaybookRun>(`/playbook-runs/${id}/steps/${stepId}/ai/apply`)
		},
		notifications: {
			list: (unreadOnly = false, limit = 50) =>
				get<{ items: AppNotification[]; unread: number }>(`/notifications?unread_only=${unreadOnly}&limit=${limit}`),
			read: (id: UUID) => post<AppNotification>(`/notifications/${id}/read`),
			readAll: () => post<void>('/notifications/read-all')
		},
		commands: {
			list: () => get<CommandDefinition[]>('/commands'),
			get: (id: string) => get<CommandDefinition>(`/commands/${id}`),
			usage: (id: string) => get<CommandUsage>(`/commands/${id}/usage`),
			create: (yaml: string) => post<CommandDefinition>('/commands', { yaml }),
			update: (id: string, yaml: string) =>
				request<CommandDefinition>(fetchFn, 'PUT', `/commands/${id}`, { yaml }),
			remove: (id: string) => del(`/commands/${id}`),
			/** Run an HTTP, MCP or plugin action once in a project (a card made for it, archived at once). */
			try: (id: string, body: { project_id: UUID; args: Record<string, unknown>; var_bindings: Record<string, UUID> }) =>
				post<{ task_id: UUID; job_id: UUID }>(`/commands/${id}/try`, body),
			render: (id: string, args: Record<string, unknown>) =>
				post<RenderedCommand>(`/commands/${id}/render`, { args })
		},
		variables: {
			kinds: () => get<VariableKind[]>('/variables/kinds'),
			createKind: (body: Pick<VariableKind, 'id' | 'name' | 'description' | 'fields'>) =>
				post<VariableKind>('/variables/kinds', body),
			updateKind: (id: string, body: Pick<VariableKind, 'id' | 'name' | 'description' | 'fields'>) =>
				request<VariableKind>(fetchFn, 'PUT', `/variables/kinds/${id}`, body),
			removeKind: (id: string) => del(`/variables/kinds/${id}`),
			sets: (params?: { kind?: string; project_id?: UUID }) => {
				const q = new URLSearchParams();
				if (params?.kind) q.set('kind', params.kind);
				if (params?.project_id) q.set('project_id', params.project_id);
				const qs = q.toString();
				return get<VariableSet[]>(`/variables/sets${qs ? `?${qs}` : ''}`);
			},
			getSet: (id: UUID) => get<VariableSet>(`/variables/sets/${id}`),
			createSet: (body: {
				kind_id: string;
				name?: string;
				description?: string;
				project_ids?: UUID[];
				values?: Record<string, unknown>;
				ephemeral?: boolean;
				rate_limit?: string | null;
			}) => post<VariableSet>('/variables/sets', body),
			updateSet: (
				id: UUID,
				body: { name?: string; description?: string; project_ids?: UUID[]; values?: Record<string, unknown>; ephemeral?: boolean; rate_limit?: string }
			) => patch<VariableSet>(`/variables/sets/${id}`, body),
			removeSet: (id: UUID) => del(`/variables/sets/${id}`),
			/** How much of its rate limit is in use now (null: it has none). */
			setUsage: (id: UUID) => get<RateUsage | null>(`/variables/sets/${id}/usage`),
			uploadFile: (id: UUID, field: string, file: File) => {
				const form = new FormData();
				form.append('file', file);
				return request<VariableSet>(fetchFn, 'PUT', `/variables/sets/${id}/files/${field}`, form);
			},
			removeFile: (id: UUID, field: string) =>
				request<VariableSet>(fetchFn, 'DELETE', `/variables/sets/${id}/files/${field}`),
			/** Reading a secret is recorded in the activity feed. Files come back base64-encoded. */
			reveal: (id: UUID, field: string) =>
				post<{ field: string; type: VarFieldType; value: unknown; filename: string | null }>(
					`/variables/sets/${id}/reveal/${field}`
				)
		},
		agents: {
			list: () => get<Agent[]>('/agents'),
			/** project_ids: null lifts the limit; leave it out to keep it. */
			update: (id: UUID, body: { tags?: string[]; max_concurrency?: number; project_ids?: UUID[] | null; segment?: string; route?: string; people?: AgentPeople | null }) =>
				patch<Agent>(`/agents/${id}`, body),
			remove: (id: UUID) => del(`/agents/${id}`)
		},
		tags: {
			/** Card tags in the projects you can see, this project's first. */
			cards: (projectId?: UUID) => get<TagSuggestion[]>(`/tags/cards${projectId ? `?project_id=${projectId}` : ''}`),
			agents: () => get<TagSuggestion[]>('/tags/agents'),
			library: () => get<TagSuggestion[]>('/tags/library'),
			/** Rename a tag on a project's cards, or merge several (onto an existing tag merges). */
			renameCards: (projectId: UUID, body: { from: string[]; to: string }) =>
				post<{ changed: Record<string, number> }>(`/projects/${projectId}/tags/rename`, body),
			/** Agents, tokens, and the cards and runs that target agents by the tags (admins). */
			renameAgents: (body: { from: string[]; to: string }) => post<{ changed: Record<string, number> }>('/tags/agents/rename', body)
		},
		mcp: {
			list: () => get<McpConnection[]>('/mcp-connections'),
			get: (id: string) => get<McpConnection>(`/mcp-connections/${encodeURIComponent(id)}`),
			create: (body: McpConnectionIn) => post<McpConnection>('/mcp-connections', body),
			update: (id: string, body: McpConnectionIn) => request<McpConnection>(fetchFn, 'PUT', `/mcp-connections/${encodeURIComponent(id)}`, body),
			remove: (id: string) => del(`/mcp-connections/${encodeURIComponent(id)}`),
			/** Connect and read its tools (a stdio one: an agent starts it first). */
			check: (id: string) => post<McpConnection>(`/mcp-connections/${encodeURIComponent(id)}/check`),
			/** A kind: mcp definition for one of its tools, as YAML to edit and save. */
			draft: (id: string, tool: string) =>
				get<{ yaml: string }>(`/mcp-connections/${encodeURIComponent(id)}/tools/${encodeURIComponent(tool)}/draft`)
		},
		pluginAgents: {
			types: () => get<PluginAgentType[]>('/plugin-agent-types'),
			machines: (plugin: string, type: string) => get<{ machines: PluginMachine[] }>(`/plugin-agent-types/${plugin}/${type}/machines`),
			import: (plugin: string, type: string, body: { machines: string[]; tags?: string[]; project_ids?: UUID[] | null }) =>
				post<Agent[]>(`/plugin-agent-types/${plugin}/${type}/import`, body),
			refresh: (plugin: string) => post<Record<string, unknown>>(`/plugin-agent-types/${plugin}/refresh`)
		},
		routes: {
			list: (projectId?: UUID) => get<NetworkRoute[]>(`/routes${projectId ? `?project_id=${projectId}` : ''}`),
			get: (id: UUID) => get<NetworkRoute>(`/routes/${id}`),
			create: (body: NetworkRouteIn) => post<NetworkRoute>('/routes', body),
			update: (id: UUID, body: Partial<NetworkRouteIn>) => request<NetworkRoute>(fetchFn, 'PATCH', `/routes/${id}`, body),
			remove: (id: UUID, force = false) => del(`/routes/${id}${force ? '?force=true' : ''}`),
			usage: (id: UUID) => get<RouteUsage>(`/routes/${id}/usage`),
			/** Bring it up on an agent and try it hop by hop (and target, host:port). */
			test: (id: UUID, body: { agent_id?: UUID | null; target?: string | null }) => post<RouteTest>(`/routes/${id}/test`, body),
			acceptHostKey: (id: UUID, hopId: string) => post<NetworkRoute>(`/routes/${id}/hops/${encodeURIComponent(hopId)}/accept-host-key`),
			fromSshHost: (body: { ssh_host_id: UUID; name: string; project_ids?: UUID[] }) => post<NetworkRoute>('/routes/from-ssh-host', body),
			plan: (body: { route_id?: string | null; task_id?: UUID | null; command_ref?: string | null; agent_id?: UUID | null; project_id?: UUID | null; shell?: boolean; image?: string | null }) =>
				post<RoutePlan>('/routes/plan', body)
		},
		reactions: {
			/** React (again with the same emoji: no change); returns its reactions. */
			add: (target: { comment?: UUID; post?: UUID }, emoji: string) =>
				post<Reaction[]>(target.comment ? `/comments/${target.comment}/reactions` : `/posts/${target.post}/reactions`, { emoji }),
			remove: (target: { comment?: UUID; post?: UUID }, emoji: string) =>
				request<Reaction[]>(fetchFn, 'DELETE',
					`${target.comment ? `/comments/${target.comment}` : `/posts/${target.post}`}/reactions?emoji=${encodeURIComponent(emoji)}`)
		},
		emojis: {
			list: () => get<CustomEmoji[]>('/emojis'),
			add: (name: string, file: File, replace = false) => {
				const form = new FormData();
				form.append('name', name);
				form.append('file', file);
				if (replace) form.append('replace', 'true');
				return post<CustomEmoji>('/emojis', form);
			},
			remove: (name: string) => del(`/emojis/${encodeURIComponent(name)}`)
		},
		sshHosts: {
			list: () => get<SshHost[]>('/ssh-hosts'),
			create: (body: SshHostIn) => post<SshHost>('/ssh-hosts', body),
			update: (id: UUID, body: SshHostIn) => request<SshHost>(fetchFn, 'PUT', `/ssh-hosts/${id}`, body),
			acceptHostKey: (id: UUID) => post<SshHost>(`/ssh-hosts/${id}/accept-host-key`),
			reconnect: (id: UUID) => post<SshHost>(`/ssh-hosts/${id}/reconnect`),
			remove: (id: UUID) => del(`/ssh-hosts/${id}`),
			config: () => get<SshConfig>('/ssh-config'),
			checkConfig: (text: string) => post<SshConfig>('/ssh-config/check', { text }),
			saveConfig: (text: string) => request<SshConfig>(fetchFn, 'PUT', '/ssh-config', { text }),
			/** An Ansible inventory's hosts (text, or a run's output that read one): nothing is added. */
			readInventory: (body: InventorySource, prefix = '') =>
				post<InventoryHost[]>(`/ssh-hosts/inventory?prefix=${encodeURIComponent(prefix)}`, body),
			/** Add the named ones as SSH hosts, with one key for them all. */
			fromInventory: (body: InventorySource & InventoryImport) =>
				post<{ added: SshHost[]; skipped: Record<string, string>; public_key: string }>('/ssh-hosts/from-inventory', body)
		},
		agentTokens: {
			list: () => get<{ tokens: AgentToken[]; shared_secret_allowed: boolean }>('/agent-tokens'),
			/** The token is in the reply only this once. */
			create: (body: { label?: string; tags?: string[]; project_ids?: UUID[] | null }) => post<AgentToken & { token: string }>('/agent-tokens', body),
			rotate: (id: UUID) => post<AgentToken & { token: string }>(`/agent-tokens/${id}/rotate`),
			revoke: (id: UUID) => post<AgentToken>(`/agent-tokens/${id}/revoke`),
			remove: (id: UUID) => del(`/agent-tokens/${id}`)
		},
		apiTokens: {
			scopes: () => get<ApiScope[]>('/tokens/scopes'),
			/** Yours; with everyone (admins), every user's. */
			list: (everyone = false) => get<ApiToken[]>(`/tokens${everyone ? '?everyone=true' : ''}`),
			/** The token is in the reply only this once. */
			create: (body: { name: string; scopes: string[]; project_ids: UUID[] | null; expires_in_days: number | null }) =>
				post<ApiToken & { token: string }>('/tokens', body),
			revoke: (id: UUID) => post<ApiToken>(`/tokens/${id}/revoke`),
			remove: (id: UUID) => del(`/tokens/${id}`)
		},
		themes: {
			list: () => get<Theme[]>('/themes'),
			get: (id: string) => get<Theme>(`/themes/${id}`),
			create: (yaml: string) => post<Theme>('/themes', { yaml }),
			update: (id: string, yaml: string) => request<Theme>(fetchFn, 'PUT', `/themes/${id}`, { yaml }),
			remove: (id: string) => del(`/themes/${id}`),
			validate: (yaml: string) => post<{ ok: boolean; errors: string[]; theme: Theme | null }>('/themes/validate', { yaml }),
			/** The instance default (public: the sign-in page shows it). */
			default: () => get<DefaultTheme>('/themes/default')
		},
		plugins: {
			list: () => get<Plugin[]>('/plugins'),
			get: (id: string) => get<Plugin>(`/plugins/${id}`),
			/** A .zip (or an https URL to one): what it is and asks for, before anything runs. */
			preview: (src: { file?: File; url?: string; directory?: string; repository?: string; path?: string }) => {
				const form = new FormData();
				if (src.file) form.append('file', src.file);
				if (src.url) form.append('url', src.url);
				if (src.directory) form.append('directory', src.directory);
				if (src.repository) {
					form.append('repository', src.repository);
					form.append('path', src.path ?? '');
				}
				return request<PluginPreview>(fetchFn, 'POST', '/plugins/preview', form);
			},
			install: (body: { token: string; source: string; approve: boolean; project_ids?: UUID[]; all_projects?: boolean; settings?: Record<string, unknown>; secrets?: Record<string, string | null>; per_user?: string[]; confirm?: string }) =>
				post<Plugin>('/plugins', body),
			/** Restricted mode (no unrestricted plugins) and safe mode (no plugin runs). */
			mode: () => get<PluginMode>('/plugin-mode'),
			setMode: (restricted: boolean) => request<PluginMode>(fetchFn, 'PUT', '/plugin-mode', { restricted }),
			/** Unrestricted plugins' scripts for Castor's own page (manifest ui slot page.script). */
			scripts: () => get<{ plugin: { id: string; name: string }; id: string; url: string }[]>('/plugin-scripts'),
			update: (id: string, body: { enabled?: boolean; all_projects?: boolean; project_ids?: UUID[]; settings?: Record<string, unknown>; secrets?: Record<string, string | null>; per_user?: string[]; actions_rate_limit?: string }) =>
				patch<Plugin>(`/plugins/${id}`, body),
			restart: (id: string) => post<Plugin>(`/plugins/${id}/restart`),
			/** The plugin directory (docs/PLUGINS.md, phase E): browse it, a plugin's page, a publisher's. */
			directory: (refresh = false) => get<PluginDirectory>(`/plugin-directory${refresh ? '?refresh=true' : ''}`),
			directoryPlugin: (id: string) => get<DirectoryPluginPage>(`/plugin-directory/plugins/${encodeURIComponent(id)}`),
			publisher: (id: string) => get<DirectoryPublisher & { plugins: DirectoryEntry[] }>(`/plugin-directory/publishers/${encodeURIComponent(id)}`),
			/** Look for newer releases of installed plugins now. */
			checkUpdates: () => post<{ updates: { id: string; name: string; from: string; to: string }[]; error?: string | null }>('/plugin-directory/check'),
			repositories: () => get<PluginRepository[]>('/plugin-repositories'),
			addRepository: (body: PluginRepositoryIn) => post<PluginRepository>('/plugin-repositories', body),
			updateRepository: (id: UUID, body: Partial<PluginRepositoryIn>) => request<PluginRepository>(fetchFn, 'PATCH', `/plugin-repositories/${id}`, body),
			removeRepository: (id: UUID) => del(`/plugin-repositories/${id}`),
			fetchRepository: (id: UUID) => post<PluginRepository>(`/plugin-repositories/${id}/fetch`),
			forgetHostKeys: (id: UUID) => post<PluginRepository>(`/plugin-repositories/${id}/forget-host-keys`),
			repositoryPlugins: () => get<{ plugins: RepoPlugin[]; errors: { repository: UUID; name: string; error: string }[] }>('/plugin-repositories/plugins'),
			remove: (id: string) => del(`/plugins/${id}`),
			logs: (id: string, limit = 200) => get<PluginLogEntry[]>(`/plugins/${id}/logs?limit=${limit}`),
			/** How much of its actions' rate limit is in use now (null: it has none). */
			usage: (id: string) => get<RateUsage | null>(`/plugins/${id}/usage`),
			runs: (id: string) => get<PluginRun[]>(`/plugins/${id}/runs`),
			/** The actions of the plugins enabled in a project. */
			actions: (projectId: UUID) => get<ProjectPluginAction[]>(`/projects/${projectId}/plugin-actions`),
			run: (pluginId: string, action: string, ctx: { project_id: UUID; task_id?: UUID; asset_id?: UUID }, file?: File) => {
				const form = new FormData();
				form.append('project_id', ctx.project_id);
				if (ctx.task_id) form.append('task_id', ctx.task_id);
				if (ctx.asset_id) form.append('asset_id', ctx.asset_id);
				if (file) form.append('file', file);
				return request<PluginRun>(fetchFn, 'POST', `/plugins/${pluginId}/actions/${action}`, form);
			},
			getRun: (id: UUID) => get<PluginRun>(`/plugin-runs/${id}`),
			projectRuns: (projectId: UUID) => get<PluginRun[]>(`/projects/${projectId}/plugin-runs`),
			/** Your own values of plugins' per-person settings (session only). */
			mine: () => get<MyPluginSettings[]>('/auth/me/plugins'),
			setMine: (id: string, body: { settings?: Record<string, unknown>; secrets?: Record<string, string | null> }) =>
				request<MyPluginSettings>(fetchFn, 'PUT', `/auth/me/plugins/${id}`, body),
			/** The panels of the plugins enabled in a project (manifest `ui:`). */
			panels: (projectId: UUID) => get<PluginPanel[]>(`/projects/${projectId}/plugin-panels`),
			/** A panel's request: the API as the plugin, or one of its ctx.ui handlers. */
			panelCall: (pluginId: string, panelId: string, body: PanelCallBody) =>
				post<{ status: number; result: unknown }>(`/plugins/${pluginId}/panels/${panelId}/call`, body)
		},
		tools: {
			list: () => get<ToolDefinition[]>('/tools'),
			get: (id: string) => get<ToolDefinition>(`/tools/${id}`),
			create: (yaml: string) => post<ToolDefinition>('/tools', { yaml }),
			update: (id: string, yaml: string) => request<ToolDefinition>(fetchFn, 'PUT', `/tools/${id}`, { yaml }),
			remove: (id: string) => del(`/tools/${id}`),
			validate: (yaml: string) =>
				post<{ ok: boolean; errors: string[]; recipe_tag?: string | null; dockerfile?: string | null }>('/tools/validate', { yaml }),
			prepare: (id: string, agentIds: string[] = []) =>
				post<{ started: string[]; skipped: Record<string, string> }>(`/tools/${id}/prepare`, { agent_ids: agentIds })
		},
		assets: {
			types: () => get<AssetType[]>('/assets/types'),
			list: (projectId: UUID, params: { type?: string; where?: string; limit?: number; status?: Asset['status']; scope?: string; seen?: 'missing' | 'present' } = {}) => {
				const q = new URLSearchParams();
				if (params.seen) q.set('seen', params.seen);
				if (params.type) q.set('type', params.type);
				if (params.where) q.set('where', params.where);
				if (params.limit !== undefined) q.set('limit', String(params.limit));
				if (params.status) q.set('status', params.status);
				if (params.scope) q.set('scope', params.scope);
				return get<{ items: Asset[]; total: number; counts: Record<string, number>; suggested: number }>(`/projects/${projectId}/assets?${q}`);
			},
			reachability: (projectId: UUID, params: { type?: string; where?: string; scope?: string; batch?: string; asset?: UUID; differs?: boolean } = {}) => {
				const q = new URLSearchParams();
				for (const [k, v] of Object.entries(params)) if (v) q.set(k, String(v));
				return get<Reachability>(`/projects/${projectId}/assets/reachability?${q}`);
			},
			segmentation: (projectId: UUID) => get<{ rules: SegmentRule[] }>(`/projects/${projectId}/segmentation`),
			setSegmentation: (projectId: UUID, rules: SegmentRule[]) => request<{ rules: SegmentRule[] }>(fetchFn, 'PUT', `/projects/${projectId}/segmentation`, { rules }),
			checkSegmentation: (projectId: UUID) => post<{ reached: number; new: number }>(`/projects/${projectId}/segmentation/check`),
			gallery: (projectId: UUID, params: { type?: string; where?: string; scope?: string; seen?: 'missing' | 'present' } = {}) => {
				const q = new URLSearchParams();
				for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
				return get<AssetGallery>(`/projects/${projectId}/assets/gallery?${q}`);
			},
			/** What changed in the project's assets between two times, from what its runs saw. */
			changes: (
				projectId: UUID,
				params: { since: string; until?: string; type?: string; scope?: string; command?: string; agent?: string; kind?: string }
			) => {
				const q = new URLSearchParams();
				for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
				return get<{ items: AssetChange[]; counts: Record<AssetChange['kind'], number>; truncated: boolean }>(`/projects/${projectId}/assets/changes?${q}`);
			},
			confirm: (id: UUID) => post<Asset>(`/assets/${id}/confirm`),
			dismiss: (id: UUID) => post<Asset>(`/assets/${id}/dismiss`),
			decide: (projectId: UUID, action: 'confirm' | 'dismiss', ids: UUID[]) =>
				post<{ done: number }>(`/projects/${projectId}/assets/suggested`, { action, ids }),
			/** Delete several of a project's assets at once. */
			removeMany: (projectId: UUID, ids: UUID[]) => post<{ deleted: number }>(`/projects/${projectId}/assets/delete`, { ids }),
			merge: (id: UUID, into: UUID) => post<Asset>(`/assets/${id}/merge`, { into }),
			/** The AI's advice on suggested assets (nothing changes): real, noise or unsure, with a reason. */
			sortSuggested: (projectId: UUID, guidance: string, ids: UUID[] = []) =>
				post<{ verdicts: AssetVerdict[]; model: string; judged: number; left: number }>(`/projects/${projectId}/assets/suggested/sort`, { guidance, ids }),
			get: (id: UUID) => get<AssetDetail>(`/assets/${id}`),
			add: (projectId: UUID, body: { type: string; fields: Record<string, unknown>; secret?: string }) => post<Asset>(`/projects/${projectId}/assets`, body),
			import: (projectId: UUID, type: string, text: string) =>
				post<{ added: number; updated: number; skipped: string[] }>(`/projects/${projectId}/assets/import`, { type, text }),
			update: (id: UUID, fields: Record<string, unknown>) => patch<Asset>(`/assets/${id}`, { fields }),
			/** Its description (markdown). */
			describe: (id: UUID, description: string) => patch<Asset>(`/assets/${id}`, { description }),
			/** Add one entry to a scope group (made if new). */
			addToScope: (projectId: UUID, entry: string, group: string) => post<Scope>(`/projects/${projectId}/scope/add`, { entry, group }),
			remove: (id: UUID) => del(`/assets/${id}`),
			reveal: (id: UUID) => post<{ secret: string }>(`/assets/${id}/reveal`),
			collect: (projectId: UUID) => post<{ added: number; updated: number; suggested: number }>(`/projects/${projectId}/assets/collect`),
			scope: (projectId: UUID) => get<Scope>(`/projects/${projectId}/scope`),
			checkScope: (projectId: UUID, q: string) => get<ScopeCheck>(`/projects/${projectId}/scope/check?q=${encodeURIComponent(q)}`),
			setScope: (projectId: UUID, body: { groups?: { name: string; include: string[] }[]; include?: string[]; exclude: string[] }) =>
				request<Scope>(fetchFn, 'PUT', `/projects/${projectId}/scope`, body),
			triggers: (projectId: UUID) => get<AssetTrigger[]>(`/projects/${projectId}/asset-triggers`),
			createTrigger: (projectId: UUID, body: Omit<AssetTrigger, 'id' | 'project_id' | 'fires' | 'created_at'>) =>
				post<AssetTrigger>(`/projects/${projectId}/asset-triggers`, body),
			updateTrigger: (id: UUID, body: Omit<AssetTrigger, 'id' | 'project_id' | 'fires' | 'created_at'>) =>
				request<AssetTrigger>(fetchFn, 'PUT', `/asset-triggers/${id}`, body),
			removeTrigger: (id: UUID) => del(`/asset-triggers/${id}`),
			fires: (projectId: UUID, status?: string) => get<AssetTriggerFire[]>(`/projects/${projectId}/asset-trigger-fires${status ? `?status=${status}` : ''}`),
			approve: (id: UUID) => post<{ status: string; reason: string }>(`/asset-trigger-fires/${id}/approve`),
			skip: (id: UUID) => post<{ status: string }>(`/asset-trigger-fires/${id}/skip`),
			linkKinds: () => get<AssetLinkKind[]>('/assets/link-kinds'),
			/** A project's relationships between confirmed assets, newest first; `counts` per kind ignore `kind`. */
			links: (projectId: UUID, params: { kind?: string; q?: string; type?: string; asset?: UUID; limit?: number } = {}) => {
				const q = new URLSearchParams();
				for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
				return get<{ items: AssetLink[]; total: number; counts: Record<string, number> }>(`/projects/${projectId}/asset-links?${q}`);
			},
			/** `out`: this asset → the other; `in`: the other → this one. */
			link: (id: UUID, body: { kind: string; to_id: UUID; direction?: 'out' | 'in'; note?: string; fields?: Record<string, unknown> }) =>
				post<AssetRelation>(`/assets/${id}/links`, body),
			updateLink: (id: UUID, body: { note?: string; fields?: Record<string, unknown> }) => patch<AssetLink>(`/asset-links/${id}`, body),
			unlink: (id: UUID) => del(`/asset-links/${id}`)
		},
		people: {
			team: () => get<PersonBrief[]>('/people'),
			get: (username: string) => get<Person>(`/people/${encodeURIComponent(username)}`)
		},
		search: (q: string, limit = 6) => get<{ query: string; groups: SearchGroup[]; note?: string }>(`/search?q=${encodeURIComponent(q)}&limit=${limit}`),
		notes: {
			list: (projectId: UUID) => get<ProjectNote[]>(`/projects/${projectId}/notes`),
			create: (projectId: UUID, body: { title: string; body: string; color?: string }) => post<ProjectNote>(`/projects/${projectId}/notes`, body),
			update: (id: UUID, body: { title?: string; body?: string; color?: string }) => patch<ProjectNote>(`/notes/${id}`, body),
			remove: (id: UUID) => del(`/notes/${id}`),
			history: (id: UUID) => get<NoteVersion[]>(`/notes/${id}/history`),
			restore: (id: UUID, index: number) => post<ProjectNote>(`/notes/${id}/restore/${index}`),
			order: (projectId: UUID, ids: UUID[]) => post<ProjectNote[]>(`/projects/${projectId}/notes/order`, { ids }),
			/** An image for a note: stored on the project (not a card); embed its download URL. */
			uploadImage: (projectId: UUID, file: File) => {
				const form = new FormData();
				form.append('file', file);
				return post<Attachment>(`/projects/${projectId}/attachments`, form);
			}
		},
		posts: {
			list: (projectId: UUID, tag?: string) => get<ProjectPost[]>(`/projects/${projectId}/posts${tag ? `?tag=${encodeURIComponent(tag)}` : ''}`),
			/** Hashtags the project's posts use, most used first. */
			tags: (projectId: UUID) => get<{ tag: string; count: number }[]>(`/projects/${projectId}/post-tags`),
			create: (projectId: UUID, body: string) => post<ProjectPost>(`/projects/${projectId}/posts`, { body }),
			update: (id: UUID, body: string) => patch<ProjectPost>(`/posts/${id}`, { body }),
			remove: (id: UUID) => del(`/posts/${id}`),
			/** Onto a card of the project, where it becomes a comment. */
			move: (id: UUID, toTaskId: UUID) => post<MoveResult>(`/posts/${id}/move`, { to_task_id: toTaskId })
		},
		dashboard: {
			summary: (projectId?: string | null) => get<DashboardSummary>(`/dashboard/summary${projectId ? `?project_id=${projectId}` : ''}`),
			feed: (params: { project_id?: string | null; kinds?: FeedKind[]; mine?: boolean; actor?: string | null; before?: number | null; limit?: number; tag?: string | null } = {}) => {
				const q = new URLSearchParams();
				if (params.project_id) q.set('project_id', params.project_id);
				if (params.actor) q.set('actor', params.actor);
				if (params.mine) q.set('mine', 'true');
				if (params.kinds?.length) q.set('kinds', params.kinds.join(','));
				if (params.before) q.set('before', String(params.before));
				if (params.limit) q.set('limit', String(params.limit));
				if (params.tag) q.set('tag', params.tag);
				return get<{ items: FeedItem[]; next_before: number | null }>(`/dashboard/feed?${q}`);
			}
		},
		activity: {
			recent: (limit = 50) => get<Activity[]>(`/activity?limit=${limit}`)
		},
		ai: {
			status: () => get<{ enabled: boolean; resolver: boolean }>('/ai/status'),
			kinds: () => get<AiKind[]>('/ai/kinds'),
			providers: () => get<AiProvider[]>('/ai/providers'),
			createProvider: (body: AiProviderIn) => post<AiProvider>('/ai/providers', body),
			updateProvider: (id: UUID, body: AiProviderIn) => request<AiProvider>(fetchFn, 'PUT', `/ai/providers/${id}`, body),
			removeProvider: (id: UUID) => del(`/ai/providers/${id}`),
			/** One short request with these settings (id: a saved provider's secrets fill blanks). */
			test: (body: AiProviderIn & { model: string; id?: UUID }) => post<{ ok: boolean; text?: string; ms?: number; error?: string }>('/ai/providers/test', body),
			models: (body: AiProviderIn & { id?: UUID }) => post<{ models: string[]; error?: string }>('/ai/providers/models', body),
			usage: () => get<{ calls: AiCall[]; calls_today: number; input_tokens_today: number; output_tokens_today: number }>('/ai/usage'),
			generate: (kind: 'command' | 'tool' | 'playbook' | 'variable_kind', prompt: string, current = '') =>
				post<AiDraft>('/ai/generate', { kind, prompt, current }),
			regex: (sample: string, want: string) =>
				post<{ options: Record<string, unknown>; preview: string[]; count: number; explanation: string; model: string }>('/ai/regex', { sample, want }),
			explain: (jobId: UUID) => post<{ text: string; model: string }>(`/ai/explain/${jobId}`)
		},
		alerts: {
			presets: () => get<AlertPresets>('/alert-presets'),
			channels: () => get<AlertChannel[]>('/alert-channels'),
			/** Names to pick from on a card or run (anyone). */
			brief: () => get<{ id: UUID; name: string; kind: string }[]>('/alert-channels/brief'),
			create: (body: AlertChannelIn) => post<AlertChannel>('/alert-channels', body),
			update: (id: UUID, body: AlertChannelIn) => request<AlertChannel>(fetchFn, 'PUT', `/alert-channels/${id}`, body),
			remove: (id: UUID) => del(`/alert-channels/${id}`),
			test: (id: UUID) => post<AlertTest>(`/alert-channels/${id}/test`),
			/** Try settings before saving (id: an existing channel's stored secrets fill blanks). */
			testDraft: (body: AlertChannelIn & { id?: UUID }) => post<AlertTest>('/alert-channels/test', body),
			deliveries: (id: UUID) => get<AlertDelivery[]>(`/alert-channels/${id}/deliveries`)
		},
		settings: {
			get: () => get<AppSettings>('/settings'),
			update: (changes: Partial<AppSettings>) => patch<AppSettings>('/settings', changes)
		},
		transfer: {
			/** Upload an archive (or a library .yaml), or re-preview a staged one with a passphrase. */
			preview: (source: { file: File } | { token: string; filename: string }, passphrase?: string) => {
				const form = new FormData();
				if ('file' in source) form.append('file', source.file);
				else {
					form.append('token', source.token);
					form.append('filename', source.filename);
				}
				if (passphrase) form.append('passphrase', passphrase);
				return post<ImportPreview>('/import/preview', form);
			},
			run: (body: { token: string; filename: string; choices: Record<string, ImportChoice>; passphrase?: string; create_users?: boolean }) =>
				post<ImportResult>('/import', body),
			history: () => get<TransferEvent[]>('/transfer/history')
		}
	};
}

export interface AlertField {
	name: string;
	label: string;
	type: 'text' | 'url' | 'password' | 'textarea' | 'select' | 'number';
	secret: boolean;
	required: boolean;
	placeholder: string;
	help: string;
	options: string[];
	default: string;
}

export interface AlertPreset {
	kind: string;
	label: string;
	icon: string;
	help: string;
	fields: AlertField[];
	/** The request it makes, to start a custom webhook from (null for the webhook itself). */
	template: { method: string; content_type: string; body: string; headers: string } | null;
}

export interface AlertPresets {
	presets: AlertPreset[];
	events: Record<string, string>;
	variables: Record<string, string>;
}

export interface AlertDelivery {
	id: UUID;
	event: string;
	title: string;
	ok: boolean;
	status: number | null;
	error: string;
	created_at: string;
}

export interface AlertChannel {
	id: UUID;
	name: string;
	kind: string;
	enabled: boolean;
	fields: Record<string, string>;
	/** Which secret fields hold a value (values never come back). */
	secrets: Record<string, boolean>;
	events: string[];
	long_minutes: number | null;
	last: AlertDelivery | null;
	failures_24h: number;
}

export interface AlertChannelIn {
	name: string;
	kind: string;
	enabled?: boolean;
	fields: Record<string, string>;
	events: string[];
	long_minutes: number | null;
}

export interface AlertTest {
	ok: boolean;
	status: number | null;
	error: string;
}

/** A card's (or a run's) alert settings. */
export interface AlertRules {
	channels: UUID[];
	on: 'finish' | 'failure' | 'none';
	long_minutes: number | null;
	decisions: boolean;
	/** People told in Castor (and on their desktop) when it finishes. */
	people?: UUID[];
	/** Groups told the same way: everyone in them who can see the project. */
	groups?: UUID[];
}

/** Instance-wide settings (Settings → General). */
export interface AppSettings {
	/** Pinned notes a project can have (1–12). */
	notes_per_project: number;
	/** LLM models per purpose ("default", "resolver"), in order: later ones are fallbacks. */
	ai_chains: Record<string, { provider: UUID; model: string }[]>;
	/** Signing in with a password; off means single sign-on only (while a provider is on). */
	password_login: boolean;
	/** The theme for everyone who hasn't picked one, and the sign-in page ("" for Castor's own). */
	default_theme: string;
	/** A sign-on provider to go straight to instead of showing the sign-in page ("": show it). */
	sso_redirect: string;
	/** A line over the sign-in buttons. */
	sign_in_message: string;
	/** The password form on the sign-in page: shown, or behind "Sign in with a password". */
	password_form: 'shown' | 'collapsed';
	/** Look for newer releases of installed plugins in the directory daily (Settings → Plugins). */
	plugin_update_checks?: boolean;
	/** Outbound requests (HTTP actions, alert channels): addresses exempt from the block on
	 *  loopback, link-local and reserved ones (CIDRs). */
	http_allow_addresses?: string[];
	/** Block private networks (10/8, 172.16/12, 192.168/16, fc00::/7) too. */
	http_block_private?: boolean;
	/** The hosts HTTP actions may call (empty: any; *.example.com for a domain's). */
	http_allowed_hosts?: string[];
	/** Runs that ask for approval need someone other than whoever started them. */
	approval_by_someone_else?: boolean;
	/** Company branding: the name instead of "Castor" ("": Castor), a line under it on the sign-in
	 *  page, a line at the foot of exported reports, and "Powered by Castor" where the name replaces it. */
	brand_name?: string;
	brand_tagline?: string;
	report_footer?: string;
	powered_by?: boolean;
}

/** People put together: @slug mentions them all; a project shared with it is theirs to see. */
export interface Group {
	id: UUID;
	slug: string;
	name: string;
	description: string;
	/** A sign-on provider group this follows at each SSO sign-in; empty: by hand only. */
	sso_group: string;
	member_count: number;
	project_count: number;
	member_ids: UUID[];
}

export interface GroupDetail extends Group {
	members: UserBrief[];
}

export type GroupIn = Pick<Group, 'slug' | 'name' | 'description' | 'sso_group'>;

/** An OpenID Connect provider people can sign in with (Settings → Sign-on). */
export type SsoProtocol = 'oidc' | 'saml';

/** A SAML provider's settings (`sso_providers.saml`). */
export interface SamlConfig {
	/** The identity provider's single sign-on URL (HTTP-Redirect binding). */
	sso_url: string;
	/** PEM certificates; a response signed with any of them is accepted. */
	certificates: string[];
	metadata_url: string;
	/** Castor's entity ID at the provider; blank: Castor's metadata URL. */
	sp_entity_id: string;
	name_id_format: string;
	subject_attribute: string;
	email_attribute: string;
	name_attribute: string;
	username_attribute: string;
	trust_email: boolean;
}

export interface SamlCertificate {
	subject: string;
	not_after: string;
	sha256: string;
}

export interface SamlOut extends SamlConfig {
	described: SamlCertificate[];
	/** Give these to the identity provider. */
	acs_url: string;
	entity_id: string;
	metadata: string;
}

export interface SamlMetadata {
	ok: boolean;
	error: string | null;
	entity_id: string;
	sso_url: string;
	certificates: string[];
	described: SamlCertificate[];
}

/** How a sign-on button looks (Settings → Sign-on → the provider's Button). */
export interface SsoBranding {
	/** "" is "Continue with <name>"; {name} is the provider's name. */
	label: string;
	style: 'theme' | 'filled' | 'outlined';
	color: string;
	/** "" works it out from the colour. */
	text_color: string;
	logo: 'none' | 'symbol' | 'icon' | 'wordmark';
	symbol: string;
}

/** A button as the sign-in page draws it. */
export interface SsoButtonInfo extends SsoBranding {
	id: string;
	name: string;
	logo_url: string | null;
	logo_dark_url: string | null;
}

export interface SignInOptions {
	providers: SsoButtonInfo[];
	password_login: boolean;
	redirect: string | null;
	message: string;
	password_form: 'shown' | 'collapsed';
}

export interface SsoProvider {
	id: string;
	name: string;
	protocol: SsoProtocol;
	/** OpenID Connect: the issuer URL. SAML: the identity provider's entity ID. */
	issuer: string;
	client_id: string;
	has_secret: boolean;
	scopes: string;
	enabled: boolean;
	default_role: UserRole;
	allowed_domains: string[];
	allowed_groups: string[];
	groups_claim: string;
	role_map: { group: string; role: UserRole }[];
	link_by_email: boolean;
	/** Register this at the provider as the redirect URI. */
	redirect_uri: string;
	/** People who have signed in through it. */
	users: number;
	saml: SamlOut | null;
	branding: SsoBranding & { has_logo: boolean; has_logo_dark: boolean; logo_url: string | null; logo_dark_url: string | null; logo_version: number };
	position: number;
}

export type SsoProviderIn = Omit<SsoProvider, 'has_secret' | 'redirect_uri' | 'users' | 'saml' | 'branding' | 'position'> & {
	client_secret?: string;
	saml?: SamlConfig;
	branding?: SsoBranding;
};

export interface AiField {
	name: string;
	label: string;
	type: 'text' | 'url' | 'password' | 'textarea';
	secret: boolean;
	required: boolean;
	placeholder: string;
	help: string;
	default: string;
}

export interface AiKind {
	kind: string;
	label: string;
	help: string;
	/** Usual models (List models asks the provider). */
	models: string[];
	fields: AiField[];
}

export interface AiProvider {
	id: UUID;
	name: string;
	kind: string;
	enabled: boolean;
	fields: Record<string, string>;
	secrets: Record<string, boolean>;
}

/** A theme for the web UI (docs/THEME_SPEC.md), compiled by the server; Castor's own look is
 *  `id: ''` and comes from lib/themes.svelte.ts, not the API. */
export interface Theme {
	id: string;
	origin: Origin | 'castor';
	name: string;
	description: string;
	modes: 'both' | 'dark' | 'light';
	colour: 'palette' | 'accent' | 'fixed';
	default_colour: string;
	preview: string[];
	css: string;
	stylesheets: string[];
	source_yaml: string;
	version: number;
	used_by: number;
	spec: Record<string, unknown>;
	/** Text roles below 4.5:1 on their surfaces, worst first (server theme_contrast.py). */
	contrast?: ThemeContrast[];
}

export interface ThemeContrast {
	mode: 'light' | 'dark';
	text: string;
	surface: string;
	ratio: number;
	message: string;
}

/** A plugin's action (castor-plugin.yaml `actions`). */
export interface PluginActionSpec {
	id: string;
	label: string;
	description: string;
	icon: string;
	on: ('project' | 'card' | 'asset')[];
	asset_types: string[];
	file: { accept: string[]; max_mb: number; required: boolean } | null;
	timeout_minutes: number;
}

export interface PluginSettingSpec {
	name: string;
	label: string;
	description: string;
	type: 'text' | 'number' | 'bool' | 'select' | 'secret';
	default: unknown;
	options: string[];
	required: boolean;
	/** Whether an admin can make it each person's own: allowed, required (always), never. */
	per_user: 'allowed' | 'required' | 'never';
	/** The address of a system it talks to: it may reach the host you set here. */
	network?: boolean;
}

/** A plugin that wants some settings from you (your own API key…), with yours. */
export interface MyPluginSettings {
	id: string;
	name: string;
	description: string;
	icon_url: string | null;
	settings_spec: PluginSettingSpec[];
	settings: Record<string, unknown>;
	secrets_set: string[];
	/** Required ones you haven't set (labels). */
	missing: string[];
}

export interface ScopeDetail {
	name: string;
	label: string;
	description: string;
}

/** An installed plugin (Settings → Plugins; docs/PLUGINS.md). */
export interface Plugin {
	id: string;
	name: string;
	version: string;
	publisher: string;
	description: string;
	homepage: string;
	license: string;
	runtime: 'sandboxed' | 'unrestricted';
	/** Its icon (castor-plugin.yaml `icon`), or null. */
	icon_url: string | null;
	source: string;
	checksum: string;
	enabled: boolean;
	all_projects: boolean;
	project_ids: UUID[];
	/** library: a plugin with no code, only library content. */
	status: 'stopped' | 'starting' | 'running' | 'crashed' | 'error' | 'library';
	status_message: string;
	running: boolean;
	granted: { permissions?: string[]; network?: string[]; events?: string[]; runtime?: string[] };
	permission_details: ScopeDetail[];
	actions: PluginActionSpec[];
	settings_spec: PluginSettingSpec[];
	settings: Record<string, unknown>;
	secrets_set: string[];
	missing_settings: string[];
	/** Settings each person sets for themselves. */
	per_user: string[];
	/** People who have set their own. */
	people_set: number;
	account: { id: UUID; username: string } | null;
	installed_by: string | null;
	installed_at: string;
	updated_at: string;
	/** False for a pack: library content only, nothing runs. */
	has_code: boolean;
	/** What it added to the library (read-only, removed with it). */
	library: PluginLibraryItem[];
	/** The directory's newest release, when it's newer than this one (update checks). */
	latest_version: string | null;
	checked_at: string | null;
	/** Its actions that are library definitions (kind: plugin), for cards and playbook steps. */
	library_actions?: { id: string; name: string; description: string }[];
	/** The most its library actions may run ("10/minute"). */
	actions_rate_limit?: string | null;
}

export type PluginLibraryKind = 'variable_kinds' | 'tools' | 'parsers' | 'commands' | 'playbooks' | 'themes';
export interface PluginLibraryItem {
	kind: PluginLibraryKind;
	id: string;
	name: string;
}

export interface DirectoryPublisher {
	id: string;
	name: string;
	github: string[];
	url: string;
	description: string;
}

/** A plugin in the directory: nothing in it is vetted; installing shows what it asks for first. */
/** A Git repository plugins are installed from (Settings → Plugins → Repositories). */
export interface PluginRepository {
	id: UUID;
	name: string;
	/** Any URL git takes: https://…, ssh://…, git@host:org/repo, git://…, file://… */
	url: string;
	/** A branch or tag ("" = the default branch). */
	ref: string;
	auth: 'none' | 'https' | 'ssh';
	username: string;
	has_secret: boolean;
	has_passphrase: boolean;
	ssh_url: boolean;
	/** SSH: the key's public half, to add to the repository as a (read-only) deploy key. */
	public_key: string | null;
	/** SSH host keys trusted on first use. */
	host_keys: { host: string; type: string; fingerprint: string }[];
	enabled: boolean;
	commit: string | null;
	fetched_at: string | null;
	error: string | null;
	/** Plugins at the fetched commit (null: not fetched). */
	plugins: number | null;
	created_at: string | null;
}

export interface PluginRepositoryIn {
	name: string;
	url: string;
	ref?: string;
	auth?: 'none' | 'https' | 'ssh';
	username?: string;
	/** Write-only: left out keeps it, "" clears it. */
	secret?: string | null;
	passphrase?: string | null;
	/** SSH: make a key on the server (see `public_key`). */
	generate_key?: boolean;
	enabled?: boolean;
}

/** A plugin folder in a plugin repository. */
export interface RepoPlugin {
	path: string;
	id: string;
	name: string;
	version: string;
	publisher: string;
	description: string;
	homepage: string;
	has_icon: boolean;
	/** Its castor-plugin.yaml can't be read. */
	problem: string | null;
	repository: { id: UUID; name: string };
	/** What an install from it is recorded as (Plugin.source). */
	source: string;
	icon_url: string | null;
	installed: string | null;
	/** Installed from this very folder. */
	installed_here: boolean;
	taken: boolean;
	update: boolean;
}

export interface DirectoryEntry {
	id: string;
	name: string;
	publisher: string;
	publisher_name: string;
	description: string;
	repo: string;
	path: string;
	tags: string[];
	source_url: string;
	icon_url: string;
	latest: { version: string; published_at: string | null } | null;
	error: string | null;
	/** The version installed here, or null. */
	installed: string | null;
	/** Something else here has this id (another publisher's plugin). */
	taken: boolean;
	update: boolean;
}

export interface PluginDirectory {
	/** False: CASTOR_PLUGIN_DIRECTORY_URL is empty on this server. */
	enabled: boolean;
	update_checks: boolean;
	castor_version: string;
	publishers: DirectoryPublisher[];
	plugins: DirectoryEntry[];
	error: string | null;
}

export interface DirectoryPluginPage extends DirectoryEntry {
	publisher_info: DirectoryPublisher | null;
	release: { version: string; tag: string; published_at: string | null; notes: string; url: string } | null;
	manifest: PluginPreview['manifest'] | null;
	readme: string | null;
	problems: string[];
}

/** What a plugin release is and asks for, before it's installed. */
export interface PluginPreview {
	token: string;
	source: string;
	checksum: string;
	size: number;
	files: number;
	/** Its icon as a data: URL (nothing's installed yet), or null. */
	icon: string | null;
	manifest: {
		id: string;
		name: string;
		version: string;
		publisher: string;
		description: string;
		homepage: string;
		license: string;
		runtime: 'sandboxed' | 'unrestricted';
		permissions: string[];
		permission_details: ScopeDetail[];
		network: string[];
		events: string[];
		actions: PluginActionSpec[];
		/** Tools it adds to Castor's MCP server for AI assistants (as `<plugin>__<name>`). */
		mcp_tools?: { name: string; description: string; read_only: boolean; destructive: boolean }[];
		/** Kinds of agent it adds: machines its system reaches, run as Castor agents. */
		agent_types?: { name: string; label: string; description: string; icon: string; containers: boolean }[];
		/** Its pages shown in Castor (sandboxed frames). */
		ui: Pick<PluginPanel, 'id' | 'slot' | 'title' | 'icon' | 'asset_types'>[];
		asset_types?: { name: string; label: string; plural: string; icon: string; description: string; fields: { name: string; label: string }[] }[];
		link_kinds?: { name: string; forward: string; reverse: string; pairs: [string, string][] }[];
		settings: PluginSettingSpec[];
		/** Library content it ships (library/<kind>/*.yaml). */
		contents?: PluginLibraryKind[];
		main?: string | null;
	};
	/** What this Castor can't do yet: installing is refused while there are any. */
	problems: string[];
	/** The library items it ships, and what they name that isn't anywhere. */
	library: PluginLibraryItem[];
	library_warnings: string[];
	/** From the directory: the release it is. */
	release: { version: string; tag: string; published_at: string | null; notes: string; url: string } | null;
	existing: { version: string; same: boolean } | null;
	/** For an update: what it asks for that wasn't approved before. */
	new_permissions: Record<string, string[]>;
}

export interface PluginMode {
	/** Unrestricted plugins can't be installed or run. */
	restricted: boolean;
	/** CASTOR_PLUGINS_RESTRICTED keeps it on. */
	restricted_locked: boolean;
	/** CASTOR_PLUGINS_SAFE_MODE: no plugin runs. */
	safe_mode: boolean;
}

export interface ProjectPluginAction extends PluginActionSpec {
	plugin: { id: string; name: string; status: Plugin['status']; icon_url: string | null; runtime?: Plugin['runtime'] };
}

/** A plugin's page shown in Castor (castor-plugin.yaml `ui`), in a sandboxed frame. */
export interface PluginPanel {
	plugin: { id: string; name: string; icon_url: string | null };
	id: string;
	slot: 'asset.panel' | 'card.tab' | 'project.page' | 'nav.page' | 'page.script';
	title: string;
	/** nav.page: its name in the navigation rail ("" = the title). */
	label?: string;
	path: string;
	/** A Material Symbols name, or a file in the plugin (then `icon_url` is where it's served). */
	icon: string;
	icon_url?: string | null;
	asset_types: string[];
	height: number;
	/** The page's signed address. */
	url: string;
}

export interface PanelCallBody {
	project_id: UUID;
	task_id?: UUID | null;
	asset_id?: UUID | null;
	kind: 'api' | 'call';
	method?: string;
	path?: string;
	query?: Record<string, unknown> | null;
	body?: unknown;
	name?: string;
	args?: unknown;
}

export interface PluginRun {
	id: UUID;
	plugin_id: string;
	plugin_name: string | null;
	action: string;
	label: string | null;
	project_id: UUID | null;
	task_id: UUID | null;
	asset_id: UUID | null;
	status: 'running' | 'succeeded' | 'failed';
	message: string;
	progress: { done?: number; total?: number; text?: string };
	file_name: string;
	file_size: number;
	started_at: string | null;
	finished_at: string | null;
}

export interface PluginLogEntry {
	id: number;
	level: 'debug' | 'info' | 'warn' | 'error';
	message: string;
	at: string;
	run_id: UUID | null;
}

/** What the browser needs to show the instance's default theme ("" id: Castor's own). */
export type DefaultTheme = Pick<Theme, 'id' | 'modes' | 'colour' | 'css' | 'stylesheets'>;

export interface AiProviderIn {
	name: string;
	kind: string;
	enabled?: boolean;
	fields: Record<string, string>;
}

export interface AiCall {
	id: UUID;
	purpose: string;
	provider_name: string;
	model: string;
	ok: boolean;
	error: string;
	input_tokens: number | null;
	output_tokens: number | null;
	ms: number;
	created_at: string;
}

export interface AiSuggestion {
	action: ResolveAction | 'ask';
	/** A corrected command, if it would change it. */
	command: string;
	reason: string;
	confidence: number;
	model: string;
	at: string;
	/** Why the resolver didn't act on it by itself. */
	note?: string;
}

export interface AiDraft {
	yaml: string;
	notes: string;
	/** Validation problems left after repairs. */
	problems: string[];
	model: string;
	spec: Record<string, unknown> | null;
}

export type ImportChoice = 'import' | 'skip' | 'replace' | 'copy';

export interface ImportItem {
	key: string;
	kind: 'parser' | 'command' | 'tool' | 'playbook' | 'variable_kind' | 'variable_set' | 'project' | 'mcp_server';
	id: string;
	name: string;
	/** new; exists (yours); builtin; same (identical, nothing to do). */
	state: 'new' | 'exists' | 'builtin' | 'same';
	choices: ImportChoice[];
	default: ImportChoice;
	/** The id, name or codename "keep both" would use. */
	new_name: string;
	notes: string[];
}

export interface ImportPreview {
	token: string;
	filename: string;
	manifest: { format: number; castor_version?: string; created_at?: string; created_by?: string; scope?: string; contents?: Record<string, number>; includes?: { jobs: boolean; activity: boolean } };
	secrets: { mode: 'none' | 'passphrase'; unlocked: boolean };
	items: ImportItem[];
	people: { matched: string[]; missing: { username: string; display_name: string }[]; can_create: boolean };
	warnings: string[];
}

export interface ImportResult {
	imported: Record<string, string[]>;
	skipped: number;
	created_users: string[];
	projects: UUID[];
}

/** A saved rate limit in use right now (rate_limits.Limiter.usage). */
export interface RateUsage {
	limit: string;
	count: number;
	period_s: number;
	concurrent: number | null;
	available: number;
	in_flight: number;
	/** Seconds until a request is allowed again (0: now). */
	next_in_s: number;
	/** The API asked to wait (Retry-After) until then. */
	paused_until: string | null;
}

export interface ExportRequest {
	everything?: boolean;
	parsers?: string[];
	commands?: string[];
	tools?: string[];
	playbooks?: string[];
	themes?: string[];
	/** Settings → MCP servers (the MCP actions exported bring theirs along). */
	mcp_servers?: string[];
	variable_kinds?: string[];
	variable_sets?: UUID[];
	routes?: UUID[];
	projects?: UUID[];
	jobs?: boolean;
	activity?: boolean;
	passphrase?: string;
	label?: string;
}

export interface TransferEvent {
	id: number;
	type: 'transfer.export' | 'transfer.import';
	message: string;
	actor_name: string;
	created_at: string;
	payload: { file?: string; secrets?: string };
}

/** Ask for an archive and save it (the server streams a zip with its file name). */
export async function downloadExport(body: ExportRequest): Promise<string> {
	const res = await fetch('/api/export', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body),
		credentials: 'same-origin'
	});
	if (!res.ok) {
		let message = res.statusText;
		try {
			const data = await res.json();
			if (typeof data.detail === 'string') message = data.detail;
		} catch {
			/* no body */
		}
		throw new ApiError(res.status, message);
	}
	const name = /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'castor-export.castor.zip';
	saveBlob(await res.blob(), name);
	return name;
}

/** Save text or a blob as a file. */
export function saveBlob(data: Blob | string, filename: string, type = 'application/yaml') {
	const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type Api = ReturnType<typeof api>;
