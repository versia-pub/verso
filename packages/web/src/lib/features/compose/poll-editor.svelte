<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import Plus from "@lucide/svelte/icons/plus";
import X from "@lucide/svelte/icons/x";
import { tick } from "svelte";
import Checkbox from "../../ui/checkbox.svelte";
import { conceal, reveal } from "../../ui/motion.ts";
import { pollDurations } from "./attachments.ts";
import type { ComposerState } from "./composer-state.svelte.ts";
import { optionHint } from "./poll-hint.ts";

type Props = {
    composer: ComposerState;
};

let { composer }: Props = $props();

const id = $props.id();
const poll = $derived(composer.draft.poll);
const limits = $derived(composer.limits);
const durations = $derived(pollDurations(limits, poll?.expiresIn));
const full = $derived(poll !== null && poll.options.length >= limits.pollOptions);
const removable = $derived(poll !== null && poll.options.length > 2);

let root = $state<HTMLElement>();

/** Puts the cursor in the option at `index`, or the last one. */
export const focusOption = async (index: number): Promise<void> => {
    await tick();

    const inputs = root?.querySelectorAll<HTMLElement>(".poll-editor__input") ?? [];
    inputs[Math.min(index, inputs.length - 1)]?.focus();
};

const setOption = (index: number, text: string): void => {
    if (poll !== null) composer.editPoll({ options: poll.options.with(index, text) });
};

const addOption = (): void => {
    if (poll === null || full) return;

    composer.editPoll({ options: [...poll.options, ""] });
    void focusOption(poll.options.length);
};

const removeOption = (index: number): void => {
    if (poll === null) return;

    composer.editPoll({ options: poll.options.filter((_, at) => at !== index) });
    void focusOption(index);
};
</script>

{#if poll !== null}
    <fieldset bind:this={root} class="poll-editor" in:reveal out:conceal>
        <legend class="visually-hidden">Poll</legend>
        {#each poll.options as option, index (index)}
            {@const hint = optionHint(option, limits.pollOptionCharacters)}
            <div class="poll-editor__row">
                <div class="poll-editor__field">
                    <label class="visually-hidden" for="{id}-option-{index}">Option {index + 1}</label>
                    <input
                        id="{id}-option-{index}"
                        class="poll-editor__input"
                        class:poll-editor__input--hinted={hint !== undefined}
                        type="text"
                        autocomplete="off"
                        placeholder="Option {index + 1}"
                        aria-describedby={hint === undefined ? undefined : `${id}-hint-${index}`}
                        value={option}
                        oninput={(event) => setOption(index, event.currentTarget.value)}
                    />
                    <span
                        class="poll-editor__marker"
                        class:poll-editor__marker--multiple={poll.multiple}
                        aria-hidden="true"
                    ></span>
                    {#if hint !== undefined}
                        <span
                            id="{id}-hint-{index}"
                            class="poll-editor__hint"
                            class:poll-editor__hint--over={hint.over}
                        >
                            {hint.label}
                        </span>
                    {/if}
                </div>
                {#if removable}
                    <button
                        type="button"
                        class="poll-editor__remove"
                        aria-label="Remove option {index + 1}"
                        onclick={() => removeOption(index)}
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                {/if}
            </div>
        {/each}
        {#if !full}
            <button type="button" class="poll-editor__add" onclick={addOption}>
                <Plus size={18} aria-hidden="true" />
                Add option
            </button>
        {/if}
        <div class="poll-editor__settings">
            <div class="poll-editor__duration">
                <label class="poll-editor__ends" for="{id}-ends">Ends in</label>
                <span class="poll-editor__select-wrap">
                    <select
                        id="{id}-ends"
                        class="poll-editor__select"
                        value={String(poll.expiresIn)}
                        onchange={(event) => composer.editPoll({ expiresIn: Number(event.currentTarget.value) })}
                    >
                        {#each durations as { seconds, label } (seconds)}
                            <option value={String(seconds)}>{label}</option>
                        {/each}
                    </select>
                    <span class="poll-editor__chevron"><ChevronDown size={16} aria-hidden="true" /></span>
                </span>
            </div>
            <Checkbox checked={poll.multiple} onChange={(multiple) => composer.editPoll({ multiple })}>
                Multiple choices
            </Checkbox>
        </div>
    </fieldset>
{/if}

<style>
@layer components {
    .poll-editor {
        --poll-marker: 16px;
        display: grid;
        gap: var(--space-2);
        min-inline-size: 0;
        margin: 0;
        padding: var(--space-3);
        border: 0;
        border-radius: var(--radius-lg);
        background: var(--soft);
    }

    .poll-editor__row {
        display: flex;
        align-items: center;
        gap: var(--space-2);
    }

    .poll-editor__field {
        position: relative;
        flex: 1;
        min-inline-size: 0;
    }

    .poll-editor__input,
    .poll-editor__select {
        box-sizing: border-box;
        min-block-size: var(--size-target);
        padding-block: 0;
        border: 1px solid var(--border);
        background: var(--surface);
        color: var(--text);
        font: inherit;
        font-size: var(--text-base);
    }

    .poll-editor__input {
        inline-size: 100%;
        padding-inline: calc(var(--space-3) + var(--poll-marker) + var(--space-2)) var(--space-3);
        border-radius: var(--radius-md);

        &::placeholder {
            color: var(--muted);
        }
    }

    .poll-editor__input--hinted {
        padding-inline-end: 4.5rem;
    }

    .poll-editor__marker {
        position: absolute;
        inset-block: 0;
        inset-inline-start: var(--space-3);
        box-sizing: border-box;
        inline-size: var(--poll-marker);
        block-size: var(--poll-marker);
        margin-block: auto;
        border: 2px solid var(--muted);
        border-radius: 50%;
        pointer-events: none;
        transition: border-radius var(--duration-base) var(--ease-out);
    }

    .poll-editor__marker--multiple {
        border-radius: calc(var(--radius-xs) / 2);
    }

    .poll-editor__hint {
        position: absolute;
        inset-block: 0;
        inset-inline-end: var(--space-3);
        display: flex;
        align-items: center;
        color: var(--muted);
        font-size: var(--text-sm);
        font-variant-numeric: tabular-nums;
        pointer-events: none;
    }

    .poll-editor__hint--over {
        color: var(--danger);
    }

    .poll-editor__remove {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        inline-size: var(--size-target);
        block-size: var(--size-target);
        padding: 0;
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--muted);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }
    }

    .poll-editor__add {
        display: inline-flex;
        align-items: center;
        justify-self: start;
        gap: var(--space-2);
        min-block-size: var(--size-target);
        padding: 0 var(--space-3);
        border: 1px solid transparent;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        font: inherit;
        font-size: var(--text-meta);
        font-weight: 600;
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }
    }

    .poll-editor__settings {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-1) var(--space-4);
        padding-block-start: var(--space-2);
        border-block-start: 1px solid var(--border);
    }

    .poll-editor__duration {
        display: flex;
        align-items: center;
        gap: var(--space-2);
    }

    .poll-editor__ends {
        font-size: var(--text-meta);
    }

    .poll-editor__select-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
    }

    .poll-editor__select {
        padding-inline: var(--space-4) calc(var(--space-3) + 16px + var(--space-2));
        border-radius: var(--radius-pill);
        appearance: none;
        cursor: pointer;
    }

    .poll-editor__chevron {
        position: absolute;
        display: flex;
        inset-inline-end: var(--space-3);
        color: var(--muted);
        pointer-events: none;
    }

    @media (hover: hover) {
        .poll-editor__remove:hover {
            background: var(--surface);
            color: var(--text);
        }

        .poll-editor__add:hover {
            background: var(--surface);
        }
    }
}
</style>
