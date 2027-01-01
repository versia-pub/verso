<script lang="ts">
import type { ReportCategory, Rule } from "../../api/mod.ts";
import Checkbox from "../../ui/checkbox.svelte";
import ErrorText from "../../ui/error-text.svelte";
import { conceal, reveal } from "../../ui/motion.ts";
import Radio from "../../ui/radio.svelte";
import { ruleIn } from "../../ui/server-panel/about.ts";
import { reasonsFor, type ReportProblem } from "./report.ts";

type Props = {
    rules: readonly Rule[];
    reason: ReportCategory | undefined;
    ruleIds: readonly string[];
    /** What to say is missing, if anything. */
    problem: ReportProblem | undefined;
    onReason: (reason: ReportCategory) => void;
    onRules: (ruleIds: readonly string[]) => void;
};

let { rules, reason, ruleIds, problem, onReason, onRules }: Props = $props();

const id = $props.id();
const reasonError = $derived(problem === "reason" ? `${id}-reason-error` : undefined);
const rulesError = $derived(problem === "rules" ? `${id}-rules-error` : undefined);

let reasonGroup = $state<HTMLFieldSetElement>();
let ruleGroup = $state<HTMLFieldSetElement>();

/** The first choice, of the rules if they are what is missing. */
export const first = (missing: ReportProblem = "reason"): HTMLInputElement | null | undefined =>
    (missing === "rules" ? ruleGroup : reasonGroup)?.querySelector("input");

const tick = (ruleId: string, ticked: boolean): void => {
    onRules(ticked ? [...ruleIds, ruleId] : ruleIds.filter((other) => other !== ruleId));
};
</script>

<!-- A radio can't be invalid, so the group is. -->
<fieldset
    bind:this={reasonGroup}
    class="report-reasons"
    role="radiogroup"
    aria-invalid={reasonError !== undefined || undefined}
    aria-describedby={reasonError}
>
    <legend class="visually-hidden">What’s wrong?</legend>
    {#if reasonError !== undefined}
        <ErrorText class="report-reasons__error" id={reasonError} text="Choose a reason" />
    {/if}
    {#each reasonsFor(rules) as { value, label, hint } (value)}
        <div class="report-reasons__reason" class:report-reasons__reason--chosen={reason === value}>
            <Radio
                name="{id}-reason"
                {value}
                checked={reason === value}
                onChange={() => onReason(value)}
                description={hint}
            >
                {label}
            </Radio>
            {#if value === "violation" && reason === "violation"}
                <fieldset
                    bind:this={ruleGroup}
                    class="report-reasons__rules"
                    aria-describedby={rulesError}
                    in:reveal
                    out:conceal
                >
                    <legend class="visually-hidden">Broken rules</legend>
                    {#if rulesError !== undefined}
                        <ErrorText class="report-reasons__error" id={rulesError} text="Choose at least one rule" />
                    {/if}
                    {#each rules as rule (rule.id)}
                        {@const { text, hint, lang } = ruleIn(rule, navigator.languages)}
                        <Checkbox
                            checked={ruleIds.includes(rule.id)}
                            aria-invalid={rulesError !== undefined || undefined}
                            onChange={(ticked) => tick(rule.id, ticked)}
                            description={hint === "" ? undefined : hint}
                            descriptionLang={lang}
                        >
                            <span class="report-reasons__text" {lang} dir="auto">{text}</span>
                        </Checkbox>
                    {/each}
                </fieldset>
            {/if}
        </div>
    {/each}
</fieldset>

<style>
@layer components {
    .report-reasons {
        display: grid;
        gap: var(--space-2);
        min-inline-size: 0;
        margin: 0;
        padding: 0;
        border: 0;
    }

    .report-reasons__reason {
        --report-reasons-inset: var(--space-3);
        --edge: var(--control-border);

        min-inline-size: 0;
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-md);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            border-color var(--duration-fast) var(--ease-out),
            box-shadow var(--duration-fast) var(--ease-out);

        /* `label` outranks the radio's own padding. */
        & > :global(label.radio) {
            padding: var(--space-2) var(--report-reasons-inset);
        }

        &:has(> :global(.radio :focus-visible)) {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: var(--focus-offset);
        }

        /* The row has the ring. */
        & > :global(.radio :focus-visible) {
            outline: none;
        }

        @media (hover: hover) {
            &:not(.report-reasons__reason--chosen):has(> :global(.radio:hover)) {
                --edge: var(--muted);
            }
        }

        &:not(.report-reasons__reason--chosen):has(> :global(.radio:active)) {
            background: var(--press);
        }

        &.report-reasons__reason--chosen {
            --edge: var(--accent-line);
            background: var(--accent-soft);

            /* Plain muted is too faint on the tint in a dark theme. */
            & :global(.option-text__description) {
                color: color-mix(in srgb, var(--text) 50%, var(--muted));
            }
        }
    }

    .report-reasons__rules {
        min-inline-size: 0;
        margin: 0;
        padding: 0 var(--report-reasons-inset) var(--space-2);
        /* Under the reason's label, past the radio and its gap. */
        padding-inline-start: calc(var(--report-reasons-inset) + var(--size-icon) + var(--space-2));
        border: 0;

        /* The box sits on the first line, with one line still a full target. */
        & > :global(label.checkbox) {
            align-items: flex-start;
            padding-block: max(var(--space-1), (var(--size-target) - 1lh) / 2);
        }

        & > :global(.checkbox > .choice-mark) {
            margin-block-start: calc((1lh - var(--size-icon)) / 2);
        }
    }

    /* A block, so right-to-left text aligns to its own side. */
    .report-reasons__text {
        display: block;
        overflow-wrap: anywhere;
    }

    .report-reasons :global(.report-reasons__error) {
        margin-block-end: var(--space-1);
    }
}
</style>
