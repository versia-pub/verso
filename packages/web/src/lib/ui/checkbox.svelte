<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLInputAttributes } from "svelte/elements";
import ChoiceMark from "./choice-mark.svelte";
import OptionText from "./option-text.svelte";

type Props = Omit<HTMLInputAttributes, "type" | "checked" | "onchange" | "children"> & {
    checked: boolean;
    /** Called with the new value when the viewer toggles it. */
    onChange: (checked: boolean) => void;
    /** A muted line under the label. */
    description?: string;
    /** The language of `description`, if it isn't the page's. */
    descriptionLang?: string;
    /** The label text. */
    children: Snippet;
};

let { checked, onChange, description, descriptionLang, children, ...rest }: Props = $props();

const id = $props.id();
</script>

<label class="checkbox">
    <ChoiceMark
        aria-describedby={description === undefined ? undefined : id}
        {...rest}
        type="checkbox"
        {checked}
        onchange={(event) => onChange(event.currentTarget.checked)}
    />
    {#if description === undefined}
        {@render children()}
    {:else}
        <OptionText {id} {description} {descriptionLang}>{@render children()}</OptionText>
    {/if}
</label>

<style>
@layer components {
    .checkbox {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-block-size: var(--size-target);
        cursor: pointer;

        &:has(> :global(.option-text)) {
            align-items: start;
            padding-block: var(--space-1);

            /* Centred on the label's first line. */
            & > :global(.choice-mark) {
                margin-block-start: calc((1lh - var(--size-icon)) / 2);
            }
        }

        &:has(:global(:disabled)) {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }
}
</style>
