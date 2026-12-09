<script lang="ts" module>
import type { LucideIcon } from "@lucide/svelte";
import ChartBar from "@lucide/svelte/icons/chart-bar";
import Flag from "@lucide/svelte/icons/flag";
import Heart from "@lucide/svelte/icons/heart";
import Pencil from "@lucide/svelte/icons/pencil";
import Repeat from "@lucide/svelte/icons/repeat";
import ShieldAlert from "@lucide/svelte/icons/shield-alert";
import SmilePlus from "@lucide/svelte/icons/smile-plus";
import Unlink from "@lucide/svelte/icons/unlink";
import UserPlus from "@lucide/svelte/icons/user-plus";
import type { IconKey } from "./row.ts";

const glyphs: Readonly<Record<IconKey, LucideIcon>> = {
    heart: Heart,
    repeat: Repeat,
    "smile-plus": SmilePlus,
    "user-plus": UserPlus,
    "chart-bar": ChartBar,
    pencil: Pencil,
    flag: Flag,
    unlink: Unlink,
    "shield-alert": ShieldAlert,
};

type Tone = "like" | "boost" | "follow" | "warning" | "plain";

/** The colour of each icon's tile. */
const tones: Readonly<Record<IconKey, Tone>> = {
    heart: "like",
    repeat: "boost",
    "user-plus": "follow",
    flag: "warning",
    unlink: "warning",
    "shield-alert": "warning",
    "smile-plus": "plain",
    "chart-bar": "plain",
    pencil: "plain",
};
</script>

<script lang="ts">
type Props = {
    icon: IconKey;
    /** A reaction's emoji, shown in place of the icon: a custom one's picture, or Unicode text. */
    emoji?: { readonly emoji: string; readonly emoji_url: string | null };
};

let { icon, emoji }: Props = $props();

const Glyph = $derived(glyphs[icon]);
</script>

<span class="notification-icon notification-icon--{emoji ? 'plain' : tones[icon]}">
    {#if emoji?.emoji_url}
        <img class="notification-icon__emoji" src={emoji.emoji_url} alt={emoji.emoji} />
    {:else if emoji}
        <span class="notification-icon__text">{emoji.emoji}</span>
    {:else}
        <Glyph size={17} aria-hidden="true" />
    {/if}
</span>

<style>
@layer components {
    .notification-icon {
        --notification-icon-color: var(--text);
        --notification-icon-bg: var(--soft);

        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        border-radius: var(--radius-sm);
        background: var(--notification-icon-bg);
        color: var(--notification-icon-color);

        &.notification-icon--like {
            --notification-icon-color: var(--like);
            --notification-icon-bg: color-mix(in srgb, var(--like) 18%, transparent);
        }

        &.notification-icon--boost {
            --notification-icon-color: var(--boost);
            --notification-icon-bg: color-mix(in srgb, var(--boost) 20%, transparent);
        }

        &.notification-icon--follow {
            --notification-icon-bg: var(--accent-soft);
        }

        &.notification-icon--warning {
            --notification-icon-color: var(--danger);
            --notification-icon-bg: color-mix(in srgb, var(--danger) 16%, transparent);
        }
    }

    .notification-icon__emoji {
        width: 1.25rem;
        height: 1.25rem;
        object-fit: contain;
    }

    .notification-icon__text {
        font-size: var(--text-lg);
        line-height: 1;
    }
}
</style>
