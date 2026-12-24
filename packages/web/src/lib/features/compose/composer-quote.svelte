<script lang="ts">
import type { Status } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import { nameOf } from "../../ui/status/name.ts";
import StatusQuote from "../../ui/status/status-quote.svelte";
import { domainOf } from "../status/app-status.ts";
import { replyExcerpt } from "./reply-excerpt.ts";

type Props = {
    /** The quoted post, if it can be shown. */
    quoteOf?: Status;
    /** What to say without `quoteOf`. */
    notice: string;
};

let { quoteOf, notice }: Props = $props();

const app = useApp();
</script>

{#if quoteOf !== undefined}
    {@const excerpt = replyExcerpt(quoteOf)}
    {@const said = excerpt.warning === undefined ? excerpt.text : `Content warning: ${excerpt.warning}`}
    <!-- `inert` hides the card from screen readers too, so this says what it shows. -->
    <p class="visually-hidden">Quoting {nameOf(quoteOf.account)}{said && `: ${said}`}</p>
    <!-- Following a link in the card would leave the draft. -->
    <div inert>
    <StatusQuote status={quoteOf} domain={domainOf(app)} />
</div>
{:else}
    <p class="composer-quote__notice">{notice}</p>
{/if}

<style>
@layer components {
    .composer-quote__notice {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }
}
</style>
