<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import type { Account } from "../../api/mod.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { statusHtml } from "../../ui/status/html.ts";
import "../../ui/status/status-html.css";

type Props = {
    account: Pick<Account, "fields" | "emojis">;
};

let { account }: Props = $props();
</script>

{#if account.fields.length > 0}
    <dl class="profile-fields">
        {#each account.fields as field, i (i)}
            {@const verified = field.verified_at !== null}
            <div class="profile-fields__field" class:profile-fields__field--verified={verified}>
                <dt class="profile-fields__name" dir="auto">
                    <EmojiText text={field.name} emojis={account.emojis} />
                </dt>
                <dd class="profile-fields__value">
                    {#if verified}
                        <span class="profile-fields__check" aria-hidden="true"><Check size={16} /></span>
                        <span class="visually-hidden">Verified link</span>
                    {/if}
                    <div class="profile-fields__html status-html" dir="auto">
                        {@html statusHtml({ content: field.value, emojis: account.emojis })}
                    </div>
                </dd>
            </div>
        {/each}
    </dl>
{/if}

<style>
@layer components {
    .profile-fields {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
        gap: var(--space-2);
        margin: 0;
    }

    .profile-fields__field {
        min-width: 0;
        padding: var(--space-2) var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);

        &.profile-fields__field--verified {
            border-color: var(--accent-strong);
            background: var(--accent-soft);
        }
    }

    .profile-fields__name {
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 600;
        overflow-wrap: anywhere;
        white-space: pre-line;
    }

    .profile-fields__value {
        display: flex;
        align-items: flex-start;
        gap: var(--space-2);
        margin: 0;
        font-size: var(--text-md);
    }

    .profile-fields__html {
        min-width: 0;
        overflow-wrap: anywhere;
    }

    /* As tall as the first line of the value, so the icon is centred on it. */
    .profile-fields__check {
        display: inline-flex;
        flex: none;
        align-items: center;
        height: 1lh;
        color: var(--link);
    }
}
</style>
