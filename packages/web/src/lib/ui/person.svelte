<script lang="ts">
import type { Snippet } from "svelte";
import Avatar from "./avatar.svelte";
import { avatarKey } from "./avatar-key.ts";
import type { Person } from "./person.ts";
import AccountHandle from "./status/account-handle.svelte";
import EmojiText from "./status/emoji-text.svelte";

type Props = {
    who: Person;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** Links the name to the profile, over the nearest positioned parent. */
    link?: boolean;
    /** Puts the handle beside the name, in small text. */
    inline?: boolean;
    /** Shown under the handle. */
    children?: Snippet;
};

let { who, domain, link = false, inline = false, children }: Props = $props();

const href = $derived(link ? who.href : undefined);
</script>

<Avatar name={who.name} src={who.avatar}
    data-avatar={href === undefined ? undefined : avatarKey(who.acct)} />
<span class="person" class:person--inline={inline}>
    <svelte:element
        this={href === undefined ? "span" : "a"}
        class={["person__name", "truncate", href !== undefined && "cover-link"]}
        {href}
        dir="auto"
        title={who.name}
    >
        <EmojiText text={who.name} emojis={who.emojis} />
    </svelte:element>
    {#if who.acct !== ""}
        <AccountHandle acct={who.acct} {domain} />
    {/if}
    {@render children?.()}
</span>

<style>
@layer components {
    .person {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        /* A wrapping row moves its button below once the text has less room than this. */
        flex: 1 1 5rem;
        min-width: 0;
    }

    /* One line: a handle with too little room wraps onto a second one, which is cut off. */
    .person--inline {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        column-gap: var(--space-1);
        height: 1lh;
        overflow: hidden;

        & > .person__name {
            flex: none;
            max-width: 100%;
        }

        & > :global(.account-handle) {
            flex: 1 1 3rem;
        }

        & > :global(.account-handle:has(.account-handle__domain)) {
            flex-basis: 5rem;
        }

        /* The domain is cut first here, as there isn't room for both. */
        & :global(.account-handle__user) {
            flex-shrink: 1;
        }

        & :global(.account-handle__domain) {
            flex-shrink: 10000;
        }
    }

    .person__name {
        color: var(--text);
        /* A right-to-left name is cut at its own end, but starts where the others do. */
        text-align: left;

        &:any-link:hover {
            text-decoration: underline;
        }
    }
}
</style>
