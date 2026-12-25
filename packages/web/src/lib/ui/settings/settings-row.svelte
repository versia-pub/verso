<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import type { Scope } from "../../session/preferences/mod.ts";
import ScopeChip from "./scope-chip.svelte";

type Props = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    /** The setting's name. */
    label: string;
    /** One line on what it does. */
    description?: string;
    /** Where the setting is kept. Leave it out to show no chip, as when signed out. */
    scope?: Scope;
    /** Called with the scope the viewer chose. */
    onScopeChange?: (scope: Scope) => void;
    /** Puts the control under the text: on phones only for `"narrow"`, always for `true`. */
    stacked?: boolean | "narrow";
    /** The control. `labelId` names it and `descriptionId` describes it. */
    children: Snippet<[labelId: string, descriptionId: string]>;
};

let { label, description, scope, onScopeChange, stacked = false, children, ...rest }: Props =
    $props();

const id = $props.id();
const labelId = $derived(`${id}-label`);
const descriptionId = $derived(`${id}-description`);
</script>

<div {...rest} class="settings-row" class:settings-row--stacked={stacked === true}
    class:settings-row--stacked-narrow={stacked === "narrow"}>
    <div class="settings-row__text">
        <div class="settings-row__head">
            <span class="settings-row__label" id={labelId}>{label}</span>
            {#if scope !== undefined && onScopeChange !== undefined}
                <ScopeChip {label} {scope} onChange={onScopeChange} />
            {/if}
        </div>
        {#if description !== undefined}
            <p class="settings-row__description" id={descriptionId}>{description}</p>
        {/if}
    </div>
    <div class="settings-row__control">
        {@render children(labelId, descriptionId)}
    </div>
</div>

<style>
@layer components {
    .settings-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3) var(--space-5);
        padding-block: var(--space-4);
    }

    /* The control drops below the text when large text leaves this less than 6rem. */
    .settings-row__text {
        flex: 1 1 6rem;
        min-width: 0;
    }

    .settings-row__head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-1) var(--space-2);
    }

    .settings-row__label {
        font-family: var(--font-display);
        font-size: var(--text-base);
        font-weight: 700;
    }

    .settings-row__description {
        margin: var(--space-1) 0 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .settings-row__control {
        min-width: 0;
    }

    .settings-row--stacked {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
    }

    @media (width < 43.75em) {
        .settings-row {
            column-gap: var(--space-3);
        }

        .settings-row__head {
            flex-direction: column;
            align-items: flex-start;
        }

        .settings-row--stacked-narrow {
            display: grid;
            grid-template-columns: minmax(0, 1fr);
        }
    }
}
</style>
