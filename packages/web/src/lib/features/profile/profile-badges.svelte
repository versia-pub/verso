<script lang="ts">
import Bot from "@lucide/svelte/icons/bot";
import Lock from "@lucide/svelte/icons/lock";
import Users from "@lucide/svelte/icons/users";
import VolumeX from "@lucide/svelte/icons/volume-x";
import type { Account } from "../../api/mod.ts";
import { roleColor } from "./account-text.ts";

type Props = {
    account: Pick<Account, "roles" | "bot" | "group" | "locked">;
    /** Whether the account follows the viewer. */
    followsYou: boolean;
    /** Whether the viewer has muted the account. */
    muted: boolean;
};

let { account, followsYou, muted }: Props = $props();

const roles = $derived(account.roles ?? []);
const any = $derived(
    followsYou || muted || roles.length > 0 || account.bot || account.group || account.locked,
);
</script>

{#if any}
    <ul class="profile-badges" aria-label="Badges">
        {#if followsYou}
            <li class="profile-badges__badge profile-badges__badge--follows">Follows you</li>
        {/if}
        {#if muted}
            <li class="profile-badges__badge">
                <VolumeX size={14} aria-hidden="true" />
                Muted
            </li>
        {/if}
        {#each roles as role (role.id)}
            <li class="profile-badges__badge">
                <span class="profile-badges__dot" style:--role-color={roleColor(role.color)}
                    aria-hidden="true"></span>
                {role.name}
            </li>
        {/each}
        {#if account.bot}
            <li class="profile-badges__badge">
                <Bot size={14} aria-hidden="true" />
                Bot
            </li>
        {/if}
        {#if account.group}
            <li class="profile-badges__badge">
                <Users size={14} aria-hidden="true" />
                Group
            </li>
        {/if}
        {#if account.locked}
            <li class="profile-badges__badge profile-badges__badge--icon">
                <Lock size={14} role="img" aria-label="Locked account" />
            </li>
        {/if}
    </ul>
{/if}

<style>
@layer components {
    .profile-badges {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
        margin: 0;
        padding: 0 var(--post-inset);
        list-style: none;
    }

    .profile-badges__badge {
        display: inline-flex;
        align-items: center;
        gap: 0.375rem;
        min-width: 0;
        padding: 0.125rem var(--space-2);
        border: 1px solid var(--border);
        border-radius: var(--radius-pill);
        background: var(--soft);
        font-size: var(--text-sm);
        font-weight: 600;
        overflow-wrap: anywhere;

        &.profile-badges__badge--follows {
            border-color: transparent;
            background: var(--accent-soft);
        }

        &.profile-badges__badge--icon {
            padding-inline: 0.375rem;
            color: var(--muted);
        }
    }

    /* A role with no colour of its own has a muted dot. */
    .profile-badges__dot {
        flex: none;
        width: 0.625rem;
        height: 0.625rem;
        border-radius: var(--radius-pill);
        background: var(--role-color, var(--muted));
        outline: 1px solid var(--image-outline);
    }
}
</style>
