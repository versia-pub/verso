<script lang="ts">
import Avatar from "../../ui/avatar.svelte";
import { nameOf } from "../../ui/status/name.ts";
import type { Suggestion } from "./suggestions.ts";

type Props = {
    suggestion: Suggestion;
};

let { suggestion }: Props = $props();
</script>

<div class="suggestion-row">
    {#if suggestion.kind === "account"}
        <Avatar
            name={nameOf(suggestion.account)}
            src={suggestion.account.avatar_static}
            size={28}
        />
        <span class="suggestion-row__name suggestion-row__name--account">
            {nameOf(suggestion.account)}
        </span>
        <span class="suggestion-row__detail">@{suggestion.account.acct}</span>
    {:else if suggestion.kind === "hashtag"}
        <span class="suggestion-row__name">#{suggestion.name}</span>
    {:else}
        {#if suggestion.url !== undefined}
            <img class="suggestion-row__emoji" src={suggestion.url} alt="" />
        {:else}
            <span class="suggestion-row__emoji" aria-hidden="true">{suggestion.text}</span>
        {/if}
        <span class="suggestion-row__name">:{suggestion.shortcode}:</span>
    {/if}
</div>

<style>
@layer components {
    .suggestion-row {
        display: flex;
        flex: 1;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
    }

    .suggestion-row__name {
        overflow: hidden;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .suggestion-row__name--account {
        color: var(--text);
        font-family: var(--font-display);
    }

    .suggestion-row__detail {
        min-width: 0;
        overflow: hidden;
        color: var(--muted);
        font-size: var(--text-sm);
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .suggestion-row__emoji {
        flex: none;
        width: 1.5rem;
        height: 1.5rem;
        font-size: 1.25rem;
        line-height: 1.5rem;
        text-align: center;
        object-fit: contain;
    }
}
</style>
