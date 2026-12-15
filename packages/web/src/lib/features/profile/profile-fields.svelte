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
            <div class="profile-fields__field">
                <dt class="profile-fields__name" dir="auto">
                    <EmojiText text={field.name} emojis={account.emojis} />
                </dt>
                <dd class="profile-fields__value">
                    {#if verified}<span class="visually-hidden">Verified link</span>{/if}
                    <div class="profile-fields__html status-html" dir="auto">
                        {@html statusHtml({ content: field.value, emojis: account.emojis })}
                    </div>
                    <!-- After the value, so verified values keep the column's edge. -->
                    {#if verified}
                        <span class="profile-fields__check" aria-hidden="true"><Check size={16} /></span>
                    {/if}
                </dd>
            </div>
        {/each}
    </dl>
{/if}

<style>
@layer components {
    .profile-fields {
        display: grid;
        grid-template-columns: fit-content(40%) minmax(0, 1fr);
        align-items: baseline;
        gap: var(--space-2) var(--space-4);
        margin: 0;
    }

    .profile-fields__field {
        display: contents;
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

    @media (width < 43.75em) {
        .profile-fields {
            grid-template-columns: minmax(0, 1fr);
            row-gap: var(--space-1);
        }

        .profile-fields__field:not(:last-child) .profile-fields__value {
            margin-block-end: var(--space-2);
        }
    }
}
</style>
