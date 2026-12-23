<script lang="ts">
import Chip from "../chip.svelte";
import { handleOf, splitAcct } from "./handle.ts";

type Props = {
    /** The account's `acct`, with a domain only for a remote account. */
    acct: string;
    /** The instance's domain, for a local account. */
    domain: string;
};

let { acct, domain }: Props = $props();

const handle = $derived(splitAcct(acct, domain));
const remote = $derived(acct.includes("@"));
</script>

<span class="account-handle" title={handleOf(acct, domain)}>
    <span class="account-handle__user">@{handle.user}</span>
    {#if remote}
        <Chip class="account-handle__domain">
            <span class="visually-hidden">@</span><span class="account-handle__domain-text">{handle.domain}</span>
        </Chip>
    {/if}
</span>

<style>
@layer components {
    /* Clipped where a parent leaves less room than the shortest domain needs. */
    .account-handle {
        display: flex;
        align-items: center;
        gap: 0.375rem;
        min-width: 0;
        overflow: hidden;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .account-handle__user,
    .account-handle__domain-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* Shrinks first, ahead of the domain. */
    .account-handle__user {
        flex: 0 10000 auto;
    }

    .account-handle :global(.account-handle__domain) {
        /* 3ch plus part of the padding, so a clipped domain still shows some text. */
        min-width: calc(3ch + 0.25rem);
        max-width: calc(14ch + 0.25rem);
        overflow: hidden;
        white-space: nowrap;
    }
}
</style>
