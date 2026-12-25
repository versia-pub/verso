<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import AccountHandle from "../../ui/status/account-handle.svelte";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { nameOf } from "../../ui/status/name.ts";
import { domainOf } from "../status/app-status.ts";
import type { Suggestion } from "./suggestions.ts";

type Props = {
    suggestion: Suggestion;
};

let { suggestion }: Props = $props();

const app = useApp();
</script>

<div class="suggestion-row">
    {#if suggestion.kind === "account"}
        <Avatar
            name={nameOf(suggestion.account)}
            src={suggestion.account.avatar_static}
            size={28}
        />
        <span class="suggestion-row__name suggestion-row__name--account truncate" dir="auto">
            <EmojiText
                text={nameOf(suggestion.account)}
                emojis={suggestion.account.emojis}
            />
        </span>
        <AccountHandle acct={suggestion.account.acct} domain={domainOf(app)} />
    {:else if suggestion.kind === "hashtag"}
        <span class="suggestion-row__name truncate">#{suggestion.name}</span>
    {:else}
        {#if suggestion.url !== undefined}
            <img class="suggestion-row__emoji" src={suggestion.url} alt="" />
        {:else}
            <span class="suggestion-row__emoji" aria-hidden="true">{suggestion.text}</span>
        {/if}
        <span class="suggestion-row__name truncate">:{suggestion.shortcode}:</span>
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
        font-weight: 600;
    }

    .suggestion-row__name--account {
        color: var(--text);
        font-family: var(--font-display);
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
