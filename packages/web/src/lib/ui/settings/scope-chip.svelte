<script lang="ts">
import type { HTMLButtonAttributes } from "svelte/elements";
import type { Scope } from "../../session/preferences/mod.ts";
import NavIcon from "../nav-icon.svelte";

type Props = Omit<HTMLButtonAttributes, "onchange" | "children"> & {
    /** The name of the setting, which the button's name starts with. */
    label: string;
    /** Where the setting is kept now. */
    scope: Scope;
    /** Called with the scope the viewer chose, the other one. */
    onChange: (scope: Scope) => void;
};

let { label, scope, onChange, ...rest }: Props = $props();

const hintId = $props.id();
const names: Readonly<Record<Scope, string>> = { device: "This device", all: "All devices" };
const hints: Readonly<Record<Scope, string>> = {
    device: "Press to keep this setting on all your devices.",
    all: "Press to keep this setting on this device only.",
};
const other = $derived<Scope>(scope === "device" ? "all" : "device");
</script>

<button
    {...rest}
    type="button"
    class="scope-chip scope-chip--{scope}"
    aria-label="{label}: {names[scope]}"
    aria-describedby={hintId}
    onclick={() => onChange(other)}
>
    <NavIcon icon={scope === "device" ? "laptop" : "cloud"} size={14} />
    {names[scope]}
    <NavIcon icon="chevrons" size={12} />
</button>
<span id={hintId} class="visually-hidden">{hints[scope]}</span>

<style>
@layer components {
    .scope-chip {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        padding: 0 var(--space-2);
        min-height: 1.5rem;
        border: 1px solid var(--border);
        border-radius: var(--radius-pill);
        color: var(--muted);
        font-size: var(--text-xs);
        font-weight: 600;
        line-height: 1;
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out),
            border-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        /* The pill is small, so its press area reaches the target size. */
        &::after {
            content: "";
            position: absolute;
            inset-block: calc((var(--size-target) - 100%) / -2);
            inset-inline: calc(-1 * var(--space-1));
        }

        &:active {
            scale: var(--scale-press);
        }
    }

    .scope-chip--device {
        border-color: var(--accent);
        background: var(--accent-soft);
        color: var(--text);
    }

    .scope-chip--all {
        border-style: dashed;
        border-color: var(--muted);
        background: transparent;
    }

    @media (hover: hover) {
        .scope-chip--device:hover {
            background: var(--accent-strong);
        }

        .scope-chip--all:hover {
            background: var(--hover);
            color: var(--text);
        }
    }

    .scope-chip--device:active {
        background: var(--accent-strong);
    }

    .scope-chip--all:active {
        background: var(--press);
        color: var(--text);
    }
}
</style>
