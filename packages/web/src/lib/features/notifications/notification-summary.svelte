<script lang="ts">
import type { Account, NotificationGroup, Status } from "../../api/mod.ts";
import type { Page } from "../../load/paged-list.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import { collapse } from "../../ui/motion.ts";
import type { Person } from "../../ui/person.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { postPath } from "../../ui/status/post-path.ts";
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
    /** Gets the first page of the accounts of a group. */
    loadAccounts: (groupKey: string) => Promise<Page<Account>>;
};

let { group, status, text, icon, person, unread, loadAccounts }: Props = $props();

const app = useApp();
const id = $props.id();
const listId = `${id}-accounts`;

let expanded = $state(false);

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
    <span lang={words.language ?? undefined} dir="auto"><EmojiText
    text={words.text}
    emojis={words.emojis}
/></span>
{/snippet}

{#snippet line()}
    <EmojiText text={text.action}
    emojis={text.actionEmojis ?? []} />{#if text.words !== undefined}{text.action === "" ? "" : " "}{#if text.direct}{@render theirs(text.words)}{:else}“{@render theirs(text.words)}”{/if}{/if}
{/snippet}

{#snippet prefix()}
    {#if text.prefix !== undefined}<span class="visually-hidden">{text.prefix} </span>{/if}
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
            ontoggle={() => (expanded = !expanded)}
        />
        {#if expanded}
            <div class="notification-summary__list" id={listId} transition:collapse>
                <NotificationAccounts
                    {people}
                    {count}
                    groupKey={group.group_key}
                    {loadAccounts}
                    domain={domainOf(app)}
                />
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

    /* Above the row's link to its post. */
    .notification-summary__list {
        position: relative;
        z-index: 1;
    }
}
</style>
