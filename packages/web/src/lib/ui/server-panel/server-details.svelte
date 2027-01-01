<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import type { Instance } from "../../api/mod.ts";
import { personOf } from "../person.ts";
import PersonRow from "../person.svelte";
import { ruleIn, versoVersion } from "./about.ts";

type Props = HTMLAttributes<HTMLDivElement> & {
    instance: Instance;
};

let { instance, class: className, ...rest }: Props = $props();

const active = $derived(instance.usage.users.active_month);
const joining = $derived(instance.registrations.message);
const contact = $derived(instance.contact);
const version = $derived(versoVersion(instance.version));
</script>

<div {...rest} class={["server-details", className]}>
    {#if instance.description !== ""}
        <p class="server-details__description" dir="auto">{instance.description}</p>
    {/if}

    {#if active > 0 || joining}
        <dl class="server-details__facts">
            {#if active > 0}
                <dt>Active</dt>
                <dd dir="auto">{active.toLocaleString("en")} {active === 1 ? "person" : "people"} this month</dd>
            {/if}
            {#if joining}
                <dt>Joining</dt>
                <!-- The server's own HTML. -->
                <dd dir="auto">{@html joining}</dd>
            {/if}
        </dl>
    {/if}

    {#if instance.rules.length > 0}
        <section>
            <h3 class="server-details__label">Rules</h3>
            <ol class="server-details__rules">
                {#each instance.rules as rule (rule.id)}
                    {@const { text, hint, lang } = ruleIn(rule, navigator.languages)}
                    <li class="server-details__rule">
                        <span {lang} dir="auto">{text}</span>
                        {#if hint !== ""}
                            <p class="server-details__hint" {lang} dir="auto">{hint}</p>
                        {/if}
                    </li>
                {/each}
            </ol>
        </section>
    {/if}

    {#if contact.account !== null || contact.email !== ""}
        <section>
            <h3 class="server-details__label">Run by</h3>
            {#if contact.account !== null}
                <div class="server-details__person">
                    <PersonRow who={personOf(contact.account.id, contact.account)}
                        domain={instance.domain} link />
                </div>
            {/if}
            {#if contact.email !== ""}
                <a class="server-details__email hit-area" href="mailto:{contact.email}">{contact.email}</a>
            {/if}
        </section>
    {/if}

    {#if version !== undefined}
        <p class="server-details__version">{version}</p>
    {/if}
</div>

<style>
@layer components {
    .server-details {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-5);
        overflow-wrap: anywhere;
    }

    .server-details__description,
    .server-details__version {
        margin: 0;
    }

    .server-details__description {
        white-space: pre-line;
    }

    .server-details__facts {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        gap: var(--space-1) var(--space-4);
        margin: 0;

        & dt {
            color: var(--muted);
        }

        & dd {
            margin: 0;
            text-align: match-parent;
        }

        & :global(p) {
            margin: 0;
        }
    }

    .server-details__label {
        margin: 0 0 var(--space-2);
    }

    .server-details__rules {
        display: grid;
        gap: var(--space-3);
        counter-reset: rule;
    }

    .server-details__rule {
        display: grid;
        grid-template-columns: 1.25em minmax(0, 1fr);
        column-gap: var(--space-2);
        counter-increment: rule;

        &::before {
            content: counter(rule);
            color: var(--link);
        }

        & > * {
            grid-column: 2;
        }
    }

    .server-details__hint {
        margin: 0;
        color: var(--muted);
    }

    .server-details__person {
        --cover-ring-offset: var(--focus-offset);

        position: relative;
        display: flex;
        align-items: center;
        gap: var(--space-3);
    }

    .server-details__email {
        display: inline-block;
        padding-block: var(--space-0);
    }

    .server-details__person + .server-details__email {
        margin-block-start: var(--space-2);

        /* Keeps its taller area for fingers off the link above. */
        @media (pointer: coarse) {
            margin-block-start: var(--space-3);
        }
    }

    .server-details__version {
        color: var(--muted);
    }
}
</style>
