<script lang="ts">
import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
import type { NotificationGroup, Status } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import { collapse } from "../../ui/motion.ts";
import type { Person } from "../../ui/person.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { postPath } from "../../ui/status/post-path.ts";
import type { FollowList } from "../profile/follow-list.svelte.ts";
import { domainOf } from "../status/app-status.ts";
import NotificationAccounts from "./notification-accounts.svelte";
import NotificationRow from "./notification-row.svelte";
import NotificationStack from "./notification-stack.svelte";
import { accountCount } from "./row.ts";
import type { RowText, Words } from "./row-text.ts";
import type { IconKey } from "./summary.ts";

type Props = {
    group: NotificationGroup;
    /** The status the group is about, once the store has it. */
    status: Status | undefined;
    /** The words of the row. */
    text: RowText;
    icon: IconKey;
    /** Looks up an account of the group. */
    person: (accountId: string) => Person;
    unread: boolean;
    /** Makes the list of everyone in a group. */
    peopleOf: (group: NotificationGroup) => FollowList;
};

let { group, status, text, icon, person, unread, peopleOf }: Props = $props();

const app = useApp();
const id = $props.id();
const listId = `${id}-accounts`;

let expanded = $state(false);
let list = $state.raw<FollowList>();

const toggle = (): void => {
    expanded = !expanded;
    if (!expanded) return;

    // Only the newest account of a group comes in full, so the names of the others load now.
    list = peopleOf(group);
    void list.loadMore();
};

const shown = $derived(status?.reblog ?? status);
const href = $derived(shown === undefined ? undefined : postPath(shown));
const emoji = $derived(group.type === "reaction" ? group.emojis?.[0] : undefined);
const lead = $derived(text.lead === undefined ? undefined : person(text.lead));
const count = $derived(accountCount(group));
const people = $derived(group.sample_account_ids.map(person));
const hasLine = $derived(text.action !== "" || text.words !== undefined);
// Without a name or a message, the line stands in the name's place.
const second = $derived(hasLine && (text.lead !== undefined || text.message !== undefined));
</script>

{#snippet theirs(words: Words)}
    <!-- The label's own dir keeps it from setting the direction of their words. -->
    <span
    dir="auto">{#if words.warning}<span class="visually-hidden" dir="ltr">{"Content warning: "}</span><TriangleAlert
    class="notification-summary__warning"
    size={16}
    aria-hidden="true"
/>{/if}<span lang={words.language ?? undefined}><EmojiText
    text={words.text}
    emojis={words.emojis}
/></span></span>
{/snippet}

{#snippet line()}
    <EmojiText text={text.action}
    emojis={text.actionEmojis ?? []} />{#if text.words !== undefined}{text.action === "" ? "" : " "}{#if text.direct}{@render theirs(text.words)}{:else}“{@render theirs(text.words)}”{/if}{/if}
{/snippet}

{#snippet prefix()}
    {#if text.prefix !== undefined}<span class="visually-hidden">{`${text.prefix} `}</span>{/if}
{/snippet}

{#snippet what()}
    {#if href === undefined}
        {@render prefix()}{@render line()}
    {:else}
        <a class="notification-summary__link cover-link" {href}>
            {@render prefix()}{@render line()}
        </a>
    {/if}
{/snippet}

{#snippet message()}
    <!-- Without a second line, the message is what opens the post. -->
    {#if href !== undefined && !second}
        <a class="notification-summary__link cover-link" {href}>
            {#if text.message !== undefined}{text.message}{:else}{@render line()}{/if}
        </a>
    {:else if text.message !== undefined}
        {text.message}
    {:else}
        {@render line()}
    {/if}
{/snippet}

<NotificationRow
    class="notification-summary"
    {lead}
    others={text.others}
    {message}
    {unread}
    {icon}
    {emoji}
    at={text.direct ? shown?.created_at : group.latest_page_notification_at}
    visibility={text.direct ? shown?.visibility : undefined}
    what={second ? what : undefined}
    said={text.direct}
    picture={text.picture}
>
    {#if text.about !== undefined}
        <p class="notification-summary__about truncate">
            “{@render theirs(text.about)}”
        </p>
    {/if}
    {#if lead !== undefined && count > 1}
        <NotificationStack
            people={people.slice(1)}
            {count}
            {expanded}
            controls={listId}
            ontoggle={toggle}
        />
        {#if expanded && list !== undefined}
            <div class="notification-summary__list" id={listId} transition:collapse>
                <!-- Opening it again while it closes brings a new list. -->
                {#key list}
                    <NotificationAccounts
                        {people}
                        {count}
                        {list}
                        domain={domainOf(app)}
                    />
                {/key}
            </div>
        {/if}
    {/if}
</NotificationRow>

<style>
@layer components {
    .notification-summary__link {
        color: inherit;
    }

    .notification-summary__about {
        margin: 0;
        color: var(--muted);
    }

    :global(.notification-summary__warning) {
        margin-inline-end: var(--space-1);
        vertical-align: calc((1cap - var(--size-icon-sm)) / 2);
    }

    /* Above the row's link to its post. */
    .notification-summary__list {
        position: relative;
        z-index: 1;
    }
}
</style>
