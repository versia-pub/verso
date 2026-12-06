<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLElement> & {
    /** The heading. */
    title: string;
    /** The heading's level: 1 for a page's own sheet, 2 for a card beside it. */
    level?: 1 | 2;
    children: Snippet;
};

let { title, level = 1, children, ...rest }: Props = $props();
</script>

<section {...rest} class="sheet sheet--level-{level}">
    <svelte:element this={level === 1 ? "h1" : "h2"}
        class="sheet__title sheet__title--level-{level}">{title}</svelte:element>
    <div class="sheet__body">
        {@render children()}
    </div>
</section>

<style>
@layer components {
    .sheet {
        padding: var(--space-4) var(--space-5);
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);
    }

    .sheet--level-2 {
        padding: var(--space-4) 18px;
    }

    .sheet__title {
        margin: 0 0 var(--space-2);
        font-size: var(--text-2xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    .sheet__title--level-2 {
        font-size: var(--text-lg);
        font-weight: 600;
        letter-spacing: 0;
    }

    .sheet__body > :first-child {
        margin-top: 0;
    }

    .sheet__body > :last-child {
        margin-bottom: 0;
    }
}
</style>
