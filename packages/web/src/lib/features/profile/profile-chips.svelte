<script lang="ts">
import Cake from "@lucide/svelte/icons/cake";
import Clock from "@lucide/svelte/icons/clock";
import MapPin from "@lucide/svelte/icons/map-pin";
import UserRound from "@lucide/svelte/icons/user-round";
import type { Account } from "../../api/mod.ts";
import { type Chip, profileChips } from "./chips.ts";

type Props = {
    account: Pick<Account, "pronouns" | "birthday" | "location" | "timezone">;
    /** What the time of a time zone chip is for, which it follows. */
    now: Date;
};

let { account, now }: Props = $props();

const kinds: Record<Chip["kind"], { icon: typeof UserRound; label: string }> = {
    pronouns: { icon: UserRound, label: "Pronouns" },
    birthday: { icon: Cake, label: "Birthday" },
    location: { icon: MapPin, label: "Location" },
    timezone: { icon: Clock, label: "Local time" },
};

const chips = $derived(
    profileChips(account, {
        language: navigator.language,
        now,
        viewerZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
);
</script>

{#if chips.length > 0}
    <ul class="profile-chips">
        {#each chips as chip (chip.kind)}
            {@const { icon: Icon, label } = kinds[chip.kind]}
            <li class="profile-chips__chip">
                <span class="profile-chips__icon" aria-hidden="true"><Icon size={16} /></span>
                <span class="visually-hidden">{label}:</span>
                <span class="profile-chips__text"
                    class:profile-chips__text--time={chip.detail !== undefined}
                    dir="auto">{chip.text}</span>
                {#if chip.detail !== undefined}
                    <span class="profile-chips__detail" dir="auto">{chip.detail}</span>
                {/if}
            </li>
        {/each}
    </ul>
{/if}

<style>
@layer components {
    .profile-chips {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .profile-chips__chip {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 0 var(--space-2);
        min-width: 0;
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-md);
        background: var(--soft);
        font-size: var(--text-meta);
    }

    .profile-chips__icon {
        display: inline-flex;
        align-self: center;
        flex: none;
        color: var(--muted);
    }

    .profile-chips__text {
        min-width: 0;
        overflow-wrap: anywhere;
        white-space: pre-line;
    }

    .profile-chips__text--time {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
    }

    .profile-chips__detail {
        min-width: 0;
        color: var(--muted);
        font-size: var(--text-sm);
        overflow-wrap: anywhere;
    }
}
</style>
