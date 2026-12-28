<script lang="ts">
import UserPlus from "@lucide/svelte/icons/user-plus";
import Users from "@lucide/svelte/icons/users";
import { untrack } from "svelte";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import type { TimelineKind } from "../timeline/sources.ts";
import TimelineHeader from "../timeline/timeline-header.svelte";
import TimelinePage from "../timeline/timeline-page.svelte";
import { listPhase, listsLookup, viewerLists } from "./access.ts";
import ListUnready from "./list-unready.svelte";
import MembersLine from "./members-line.svelte";
import { listHref } from "./names.ts";

type Props = {
    /** The route's list. */
    id: string;
};

let { id }: Props = $props();

const app = useApp();

const lists = $derived(viewerLists(app));
const list = $derived(lists?.find(id));
const known = $derived(list !== undefined);
const timeline = $derived<TimelineKind>({ kind: "list", id });
/** The list that a load has answered for. */
let lookedFor = $state<string>();

const phase = $derived(listPhase({
    ...listsLookup(app),
    known,
    looked: lookedFor === id,
}));

// Lists loaded before the page opened may lack a new one.
$effect(() => {
    const shown = lists;
    const wanted = id;
    if (shown === undefined || known) return;

    lookedFor = undefined;
    untrack(() => void shown.lookFor(wanted).then(() => (lookedFor = wanted)));
});

/** The list last on screen. */
let onScreen: string | undefined;

// A list that goes takes its title menu along, and the focus may have been in it. Checked once the
// answer is in, as the phone's top bar drops the menu at its own time.
$effect(() => {
    if (phase === "ready") onScreen = id;
    if (phase !== "missing" || onScreen !== id) return;
    if (document.activeElement !== document.body) return;

    document.getElementById("main")?.focus({ preventScroll: true });
});

const members = $derived(known ? lists?.members(id) : undefined);

// Each visit loads the members again.
$effect(() => {
    const shown = members;
    untrack(() => void shown?.task.run());
});

const refreshMembers = async (): Promise<string | undefined> => await members?.refresh();

const memberless = $derived(members?.accounts?.length === 0 && !members.more);
</script>

{#snippet addPeople()}
    <Button variant="strong" onclick={() => app.listEditor.open({ id, addPeople: true })}>
        <UserPlus size={16} aria-hidden="true" />
        Add people
    </Button>
{/snippet}

{#if phase === "ready" && list !== undefined}
    <TimelinePage
    {timeline}
    title={list.title}
    empty={memberless
        ? {
            icon: Users,
            title: "Nothing to read yet",
            hint: "Add people you follow to see their posts here.",
            children: addPeople,
        }
        : undefined}
    onrefresh={refreshMembers}
>
        {#snippet header()}
            <TimelineHeader current={listHref(id)} />
            <MembersLine {members} onedit={() => app.listEditor.open({ id })} />
        {/snippet}
    </TimelinePage>
{:else if phase !== "ready"}
    <ListUnready
    {phase}
    {lists}
    next={() => document.querySelector<HTMLElement>("#main .list-frame [tabindex='-1']")}
/>
{/if}
