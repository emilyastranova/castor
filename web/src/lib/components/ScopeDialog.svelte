<script lang="ts">
	import type { Scope, ScopeCheck, UUID } from '$lib/api';
	import { api, ApiError } from '$lib/api';
	import { Button, Dialog, Icon, IconButton, TextField } from '$lib/m3';
	import { copyText } from '$lib/copyCode';
	import { snackbar } from '$lib/snackbar.svelte';

	/** The whole scope, for when it's too long for the Assets page's bar: search it, check one
	 *  address, hostname or URL against it, and filter the inventory by a group. */
	interface Props {
		open?: boolean;
		projectId: UUID;
		scope: Scope;
		/** The group (or '-' for the exclusions) to bring into view when it opens. */
		focus?: string | null;
		/** The group the inventory shows now ('' everything, '-' outside scope). */
		filter?: string;
		onfilter?: (group: string) => void;
		onedit?: () => void;
	}
	let { open = $bindable(false), projectId, scope, focus = null, filter = '', onfilter, onedit }: Props = $props();

	const FIRST = 120; // entries shown per group before "Show all"
	let query = $state('');
	let expanded = $state<Record<string, boolean>>({});
	let check = $state<ScopeCheck | null>(null);
	let checkError = $state<string | null>(null);

	let openedFor = false;
	$effect(() => {
		if (open && !openedFor) {
			openedFor = true;
			query = '';
			check = null;
			expanded = {};
			if (focus) setTimeout(() => document.getElementById(sectionId(focus))?.scrollIntoView({ block: 'start' }), 60);
		} else if (!open) openedFor = false;
	});

	// Does what was typed look like something to check, not only words to find?
	const checkable = (q: string) => /^[a-z0-9.*:[\]/_-]+$/i.test(q) && (/[.:]/.test(q) || q.includes('//'));
	$effect(() => {
		const q = query.trim();
		check = null;
		checkError = null;
		if (!q || !checkable(q)) return;
		const t = setTimeout(() => {
			api()
				.assets.checkScope(projectId, q)
				.then((r) => {
					if (query.trim() === q) check = r;
				})
				.catch((err) => (checkError = err instanceof ApiError ? err.message : 'Could not check it'));
		}, 250);
		return () => clearTimeout(t);
	});

	const sectionId = (name: string) => `scope-section-${encodeURIComponent(name)}`;
	let needle = $derived(query.trim().toLowerCase());
	let covering = $derived(new Set([...(check?.matches.map((m) => m.entry) ?? []), ...(check?.excluded_by ?? [])]));
	const matches = (e: string) => !needle || e.toLowerCase().includes(needle) || covering.has(e);
	let sections = $derived([
		...scope.groups.map((g) => ({ key: g.name, name: g.name, entries: g.include, excluded: false })),
		...(scope.exclude.length ? [{ key: '-', name: 'Excluded', entries: scope.exclude, excluded: true }] : [])
	]);
	let total = $derived(scope.include.length + scope.exclude.length);
	let found = $derived(sections.reduce((n, s) => n + s.entries.filter(matches).length, 0));

	async function copy(entries: string[], what: string) {
		if (await copyText(entries.join('\n'))) snackbar.show(`Copied ${entries.length} ${what} entr${entries.length === 1 ? 'y' : 'ies'}`);
	}
</script>

<Dialog bind:open title="Project scope" icon="verified" size="lg">
	<div class="flex flex-col gap-4 pt-2 pb-2">
		<div class="sticky top-0 z-10 -mx-1 flex flex-col gap-2 bg-surface-container-high px-1 pb-2">
			<TextField
				label="Find an entry, or check an address, hostname or URL"
				bind:value={query}
				leadingIcon="search"
				trailingIcon={query ? 'close' : undefined}
				trailingLabel="Clear"
				ontrailing={() => (query = '')}
				autofocus
			/>
			{#if check}
				<div
					class="flex items-start gap-2 rounded-md px-3 py-2 body-medium {check.in_scope
						? 'bg-primary-container text-on-primary-container'
						: check.excluded_by.length
							? 'bg-error-container text-on-error-container'
							: 'bg-surface-container-highest text-on-surface'}"
					role="status"
				>
					<Icon name={check.in_scope ? 'check_circle' : check.excluded_by.length ? 'block' : 'help'} size={20} class="mt-px shrink-0" />
					<p class="min-w-0">
						<span class="font-mono break-all">{check.target || query.trim()}</span>
						{#if check.in_scope}
							is in scope: {#each check.groups as g, i (g)}{i ? ', ' : ''}<b class="font-medium">{g}</b>
								<span class="opacity-80">({check.matches.filter((m) => m.group === g).map((m) => m.entry).join(', ')})</span>{/each}.
						{:else if check.excluded_by.length}
							is excluded by <span class="font-mono">{check.excluded_by.join(', ')}</span>{check.matches.length ? `, although ${check.matches.map((m) => m.entry).join(', ')} would take it in` : ''}.
						{:else}
							isn't in the scope.
						{/if}
					</p>
				</div>
			{:else if checkError}
				<p class="body-small text-error" role="alert">{checkError}</p>
			{/if}
			<p class="body-small text-on-surface-variant">
				{#if needle}{found} of {total} entr{total === 1 ? 'y' : 'ies'} match{:else}{scope.groups.length} group{scope.groups.length === 1 ? '' : 's'}, {scope.include.length} entr{scope.include.length === 1 ? 'y' : 'ies'}{scope.exclude.length ? `, ${scope.exclude.length} excluded` : ''}. A domain covers its subdomains; exclusions win over every group.{/if}
			</p>
		</div>

		{#each sections as s (s.key)}
			{@const shown = s.entries.filter(matches)}
			{#if !needle || shown.length}
				<section id={sectionId(s.key)} class="flex scroll-mt-32 flex-col gap-2" aria-label={s.name}>
					<div class="flex flex-wrap items-center gap-2">
						<h3 class="flex items-center gap-2 title-small text-on-surface">
							{#if s.excluded}<Icon name="block" size={18} class="text-on-surface-variant" />{/if}{s.name}
							<span class="rounded-full bg-surface-container-highest px-2 py-px label-small text-on-surface-variant">{needle ? `${shown.length} of ${s.entries.length}` : s.entries.length}</span>
						</h3>
						<span class="ml-auto flex items-center gap-1">
							{#if onfilter && !s.excluded}
								<Button variant="text" icon={filter === s.key ? 'filter_alt_off' : 'filter_alt'} onclick={() => { onfilter(filter === s.key ? '' : s.key); open = false; }}>
									{filter === s.key ? 'Show everything' : 'Show its assets'}
								</Button>
							{/if}
							{#if s.entries.length}<IconButton icon="content_copy" label="Copy {s.name}'s entries" onclick={() => copy(needle ? shown : s.entries, s.name)} />{/if}
						</span>
					</div>
					{#if s.entries.length}
						<ul class="flex flex-wrap gap-1.5">
							{#each expanded[s.key] || needle ? shown : shown.slice(0, FIRST) as e (e)}
								<li
									class="rounded-xs px-1.5 py-0.5 font-mono text-[12px] {s.excluded ? 'border border-outline-variant text-on-surface-variant line-through' : 'bg-primary-container text-on-primary-container'} {covering.has(e) ? 'outline-2 outline-offset-1 outline-primary' : ''}"
								>
									{e}
								</li>
							{/each}
						</ul>
						{#if !needle && !expanded[s.key] && shown.length > FIRST}
							<Button variant="text" class="self-start" onclick={() => (expanded = { ...expanded, [s.key]: true })}>Show all {shown.length}</Button>
						{/if}
					{:else}
						<p class="body-small text-on-surface-variant">Empty.</p>
					{/if}
				</section>
			{/if}
		{:else}
			<p class="py-6 text-center body-medium text-on-surface-variant">No scope yet: triggered runs wait for approval.</p>
		{/each}
		{#if needle && !found && !check}
			<p class="py-4 text-center body-medium text-on-surface-variant">No entry has “{query.trim()}” in it.</p>
		{/if}
	</div>
	{#snippet actions()}
		{#if onedit}<Button variant="text" icon="edit" onclick={() => { open = false; onedit(); }}>Edit scope</Button>{/if}
		<Button onclick={() => (open = false)}>Done</Button>
	{/snippet}
</Dialog>
