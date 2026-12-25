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
    /** Shown under the handle. */
    children?: Snippet;
};

let { who, domain, link = false, children }: Props = $props();

const href = $derived(link ? who.href : undefined);
</script>

<Avatar name={who.name} src={who.avatar}
    data-avatar={href === undefined ? undefined : avatarKey(who.acct)} />
<span class="person">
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

    .person__name {
        color: var(--text);
        font-family: var(--font-display);
        font-weight: 600;
        /* A right-to-left name is cut at its own end, but starts where the others do. */
        text-align: left;

        &:any-link:hover {
            text-decoration: underline;
        }
    }
}
</style>
