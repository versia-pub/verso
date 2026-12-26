<script lang="ts">
import Bot from "@lucide/svelte/icons/bot";
import Users from "@lucide/svelte/icons/users";
import VolumeX from "@lucide/svelte/icons/volume-x";
import type { Account } from "../../api/mod.ts";
import Chip from "../../ui/chip.svelte";
import { roleColor } from "./account-text.ts";

type Props = {
    account: Pick<Account, "roles" | "bot" | "group">;
    /** Whether the account follows the viewer. */
    followsYou: boolean;
    /** Whether the viewer has muted the account. */
    muted: boolean;
};

let { account, followsYou, muted }: Props = $props();

const roles = $derived(account.roles ?? []);
const any = $derived(
    followsYou || muted || roles.length > 0 || account.bot || account.group,
);
</script>

{#if any}
    <ul class="profile-badges" aria-label="Badges">
        {#if followsYou}
            <li class="profile-badges__item"><Chip size="medium">Follows you</Chip></li>
        {/if}
        {#if muted}
            <li class="profile-badges__item">
                <Chip size="medium">
                    <VolumeX size={16} aria-hidden="true" />
                    Muted
                </Chip>
            </li>
        {/if}
        {#each roles as role (role.id)}
            <li class="profile-badges__item">
                <Chip size="medium">
                    <span class="profile-badges__dot" style:--role-color={roleColor(role.color)}
                        aria-hidden="true"></span>
                    {role.name}
                </Chip>
            </li>
        {/each}
        {#if account.bot}
            <li class="profile-badges__item">
                <Chip size="medium">
                    <Bot size={16} aria-hidden="true" />
                    Bot
                </Chip>
            </li>
        {/if}
        {#if account.group}
            <li class="profile-badges__item">
                <Chip size="medium">
                    <Users size={16} aria-hidden="true" />
                    Group
                </Chip>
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
        padding: 0 var(--post-inset);
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    .profile-badges__item {
        display: flex;
        min-width: 0;
    }

    /* A role with no colour of its own has a muted dot. */
    .profile-badges__dot {
        flex: none;
        width: var(--space-2);
        height: var(--space-2);
        border-radius: var(--radius-pill);
        background: var(--role-color, var(--muted));
        outline: var(--line) solid var(--image-outline);
    }
}
</style>
