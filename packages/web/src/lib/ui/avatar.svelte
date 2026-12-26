<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLSpanElement> & {
    /** Who it is, for the letter shown when there is no picture. */
    name: string;
    /** The picture's address. */
    src?: string;
    /** Width and height in pixels; the avatar size token by default. */
    size?: number;
};

let { name, src, size, ...rest }: Props = $props();

const initial = $derived(Array.from(name.replace(/^@/, ""))[0]?.toUpperCase() ?? "");
</script>

<span {...rest} class="avatar" style:--avatar-size={size === undefined ? undefined : `${size}px`}
    aria-hidden="true">
    {#if src !== undefined}
        <img class="avatar__image" {src} alt="" loading="lazy" />
    {:else}
        {initial}
    {/if}
</span>

<style>
@layer components {
    .avatar {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: var(--avatar-size, var(--size-avatar));
        height: var(--avatar-size, var(--size-avatar));
        border-radius: calc(var(--avatar-round) * 100%);
        background: var(--soft);
        color: var(--text);
        font-family: var(--font-display);
        font-size: calc(var(--avatar-size, var(--size-avatar)) * 0.4);
        font-weight: 700;
        overflow: hidden;
    }

    .avatar__image {
        width: 100%;
        height: 100%;
        border-radius: inherit;
        object-fit: cover;
        outline: var(--line) solid var(--image-outline);
        outline-offset: calc(-1 * var(--line));
    }
}
</style>
