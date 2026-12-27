<script lang="ts">
import type { Snippet } from "svelte";
import type { Account } from "../../api/mod.ts";
import Avatar from "../avatar.svelte";
import { nameOf } from "./name.ts";
import StatusAuthor from "./status-author.svelte";

type Props = {
    account: Pick<Account, "acct" | "username" | "display_name" | "emojis" | "avatar_static">;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** Shows a remote account's domain after the handle. */
    showDomain?: boolean;
    /** What is at the end of the row, like the time. */
    end?: Snippet;
};

let { account, domain, showDomain = false, end }: Props = $props();
</script>

<div class={["status-compact-head", showDomain && "status-compact-head--full"]}>
    <Avatar name={nameOf(account)} src={account.avatar_static} size={20} />
    <StatusAuthor {account} {domain} size={showDomain ? "full" : "compact"} />
    {#if end !== undefined}
        <div class="status-compact-head__end">
            {@render end()}
        </div>
    {/if}
</div>

<style>
@layer components {
    .status-compact-head {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;

        /* Less than an avatar (1.25rem), an 8ch name (4.8125), the gaps (1.5) and a time like
           "30 Sept" (4.4375): the handle and time take a second line. */
        @container (width < 12rem) {
            flex-wrap: wrap;
            row-gap: 0;
        }

        /* The same with a 5ch handle, a cut domain and a date with its year. */
        &.status-compact-head--full {
            @container (width < 17.5rem) {
                flex-wrap: wrap;
                row-gap: 0;
            }
        }
    }

    /* Not positioned, so a link in it can cover a card around the post. */
    .status-compact-head__end {
        flex: none;
        margin-inline-start: auto;

        /* A date too long to share the line takes the next one, and wraps if wider than the row. */
        @container (width < 12rem) {
            max-width: 100%;
            text-align: end;

            & :global(.relative-time) {
                white-space: normal;
            }
        }
    }
}
</style>
