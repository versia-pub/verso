<script lang="ts">
import Avatar from "./avatar.svelte";

type Props = {
    /** Who is drawn, in order. */
    people: readonly { readonly id: string; readonly name: string; readonly avatar?: string }[];
    /** Each picture's width and height in pixels. */
    size: number;
    /** How many there are besides them, counted after the pictures. */
    more?: number;
};

let { people, size, more = 0 }: Props = $props();
</script>

<!-- A parent restyles it with `--stack-ring`, `--stack-more-bg` and `--stack-border`. -->
<span class="avatar-stack" style:--stack-avatar="{size}px">
    {#each people as person (person.id)}
        <span class="avatar-stack__item">
            <Avatar name={person.name} src={person.avatar} {size} />
        </span>
    {/each}
    {#if more > 0}
        <span class="avatar-stack__item">
            <span class="avatar-stack__more">+{more}</span>
        </span>
    {/if}
</span>

<style>
@layer components {
    .avatar-stack {
        display: flex;
    }

    .avatar-stack__item {
        display: inline-flex;
        border: var(--stack-border, var(--line-strong)) solid var(--stack-ring, var(--surface));
        border-radius: calc(var(--stack-avatar) * var(--avatar-round) + var(--stack-border,
            var(--line-strong)));
        background: var(--stack-ring, var(--surface));
        transition: border-color var(--duration-fast) var(--ease-out),
            background-color var(--duration-fast) var(--ease-out);

        &:not(:first-child) {
            margin-inline-start: calc(-1 * var(--space-2));
        }
    }

    .avatar-stack__more {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: var(--stack-avatar);
        height: var(--stack-avatar);
        padding-inline: var(--space-2);
        border-radius: calc(var(--stack-avatar) * var(--avatar-round));
        background: var(--stack-more-bg, var(--soft));
        font-size: var(--text-sm);
        font-weight: 600;
        transition: background-color var(--duration-fast) var(--ease-out);
    }
}
</style>
