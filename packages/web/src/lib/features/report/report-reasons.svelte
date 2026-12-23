<script lang="ts">
import type { ReportCategory, Rule } from "../../api/mod.ts";
import Checkbox from "../../ui/checkbox.svelte";
import { conceal, reveal } from "../../ui/motion.ts";
import Radio from "../../ui/radio.svelte";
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

/** Focuses the first choice, of the rules if they are what is missing. */
export const focusFirst = (missing: ReportProblem = "reason"): void => {
    (missing === "rules" ? ruleGroup : reasonGroup)?.querySelector("input")?.focus();
};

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
    <legend class="report-reasons__legend field__label">What's wrong?</legend>
    {#if reasonError !== undefined}
        <p class="report-reasons__error" id={reasonError}>Choose a reason.</p>
    {/if}
    {#each reasonsFor(rules) as { value, label, hint } (value)}
        <div class="report-reasons__reason" class:report-reasons__reason--chosen={reason === value}>
            <Radio
                name="{id}-reason"
                {value}
                checked={reason === value}
                onChange={() => onReason(value)}
            >
                <span class="report-reasons__text">
                    <span class="report-reasons__label">{label}</span>
                    <span class="report-reasons__hint">{hint}</span>
                </span>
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
                        <p class="report-reasons__error" id={rulesError}>Choose at least one rule.</p>
                    {/if}
                    {#each rules as rule (rule.id)}
                        <Checkbox
                            checked={ruleIds.includes(rule.id)}
                            aria-invalid={rulesError !== undefined || undefined}
                            onChange={(ticked) => tick(rule.id, ticked)}
                        >
                            <span class="report-reasons__text">
                                <span dir="auto">{rule.text}</span>
                                {#if rule.hint !== ""}
                                    <span class="report-reasons__hint" dir="auto">{rule.hint}</span>
                                {/if}
                            </span>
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
        gap: 0.375rem;
        min-inline-size: 0;
        margin: 0;
        padding: 0;
        border: 0;
    }

    .report-reasons__legend {
        margin-block-end: var(--space-2);
        padding: 0;
    }

    .report-reasons__reason {
        --report-reasons-inset: var(--space-3);

        min-inline-size: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            border-color var(--duration-fast) var(--ease-out);

        & > :global(.radio) {
            gap: var(--space-3);
            padding: var(--space-2) var(--report-reasons-inset);
        }

        &:has(> :global(.radio :focus-visible)) {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: 2px;
        }

        /* The row has the ring. */
        & > :global(.radio :focus-visible) {
            outline: none;
        }

        @media (hover: hover) {
            &:not(.report-reasons__reason--chosen):has(> :global(.radio:hover)) {
                background: var(--hover);
            }
        }

        &:not(.report-reasons__reason--chosen):has(> :global(.radio:active)) {
            background: var(--press);
        }

        &.report-reasons__reason--chosen {
            border-color: var(--accent);
            background: color-mix(in srgb, var(--accent) 12%, transparent);
        }
    }

    .report-reasons__rules {
        min-inline-size: 0;
        margin: 0;
        padding: 0 var(--report-reasons-inset) var(--space-2);
        /* Under the reason's label, past the radio and its gap. */
        padding-inline-start: calc(var(--report-reasons-inset) + 20px + var(--space-3));
        border: 0;

        /* The box sits on the first line, with one line still a full target. */
        & > :global(.checkbox) {
            align-items: flex-start;
            padding-block: calc((var(--size-target) - 20px) / 2);
        }
    }

    .report-reasons__text {
        display: grid;
        min-inline-size: 0;
        overflow-wrap: anywhere;
    }

    .report-reasons__label {
        font-weight: 600;
    }

    .report-reasons__hint {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    .report-reasons__error {
        margin: 0 0 var(--space-1);
        color: var(--danger);
        font-size: var(--text-meta);
    }
}
</style>
