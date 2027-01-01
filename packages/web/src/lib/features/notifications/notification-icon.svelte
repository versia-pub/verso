<script lang="ts" module>
import type { LucideIcon } from "@lucide/svelte";
import AtSign from "@lucide/svelte/icons/at-sign";
import Bell from "@lucide/svelte/icons/bell";
import ChartBar from "@lucide/svelte/icons/chart-bar";
import Flag from "@lucide/svelte/icons/flag";
import Heart from "@lucide/svelte/icons/heart";
import Pencil from "@lucide/svelte/icons/pencil";
import Quote from "@lucide/svelte/icons/quote";
import Repeat from "@lucide/svelte/icons/repeat";
import Reply from "@lucide/svelte/icons/reply";
import ShieldAlert from "@lucide/svelte/icons/shield-alert";
import SmilePlus from "@lucide/svelte/icons/smile-plus";
import Unlink from "@lucide/svelte/icons/unlink";
import UserPlus from "@lucide/svelte/icons/user-plus";
import type { IconKey } from "./summary.ts";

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
    "at-sign": AtSign,
    reply: Reply,
    quote: Quote,
    bell: Bell,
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
    "at-sign": "plain",
    reply: "plain",
    quote: "plain",
    bell: "plain",
};
</script>

<script lang="ts">
type Props = {
    icon: IconKey;
    /** A reaction's emoji, shown in place of the icon: a custom one's picture, or Unicode text. */
    emoji?: { readonly emoji: string; readonly emoji_url: string | null };
    /** A "tile" stands alone. A "badge" is decorative and sits on a positioned parent's corner. */
    variant?: "tile" | "badge";
};

let { icon, emoji, variant = "tile" }: Props = $props();

const Glyph = $derived(glyphs[icon]);
</script>

<span
    class="notification-icon notification-icon--{emoji ? 'plain' : tones[icon]}"
    class:notification-icon--badge={variant === "badge"}
    aria-hidden={variant === "badge" ? "true" : undefined}
>
    {#if emoji?.emoji_url}
        <img class="notification-icon__emoji" src={emoji.emoji_url} alt={emoji.emoji} />
    {:else if emoji}
        <span class="notification-icon__text">{emoji.emoji}</span>
    {:else}
        <Glyph size={variant === "badge" ? 12 : 16} aria-hidden="true" />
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
        width: var(--size-control-sm);
        height: var(--size-control-sm);
        border-radius: var(--radius-md);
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

    /* A border, not a box-shadow ring, which lets the avatar show through where they meet. */
    .notification-icon.notification-icon--badge {
        position: absolute;
        inset-block-end: calc(-1 * var(--space-1));
        inset-inline-end: calc(-1 * var(--space-1));
        width: var(--size-icon);
        height: var(--size-icon);
        border: var(--line-strong) solid transparent;
        border-radius: 50%;
        /* The ring is the surface behind the border, with the row's tint. */
        background:
            linear-gradient(var(--notification-icon-bg) 0 0) padding-box,
            linear-gradient(var(--row-tint, transparent) 0 0) border-box,
            var(--surface);

        &.notification-icon--like {
            --notification-icon-bg: color-mix(in srgb, var(--like) 18%, var(--surface));
        }

        &.notification-icon--boost {
            --notification-icon-bg: color-mix(in srgb, var(--boost) 20%, var(--surface));
        }

        &.notification-icon--follow {
            --notification-icon-bg: color-mix(in srgb, var(--accent-tint) 24%, var(--surface));
        }

        &.notification-icon--warning {
            --notification-icon-bg: color-mix(in srgb, var(--danger) 16%, var(--surface));
        }

        .notification-icon__emoji {
            width: 12px;
            height: 12px;
        }
    }

    .notification-icon__emoji {
        width: var(--size-icon);
        height: var(--size-icon);
        object-fit: contain;
    }
}
</style>
