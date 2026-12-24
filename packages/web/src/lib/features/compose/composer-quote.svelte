<script lang="ts">
import type { Status } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import StatusQuote from "../../ui/status/status-quote.svelte";
import { domainOf } from "../status/app-status.ts";
import PostReference from "./post-reference.svelte";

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
    <PostReference opening="Quoting" status={quoteOf}>
    <StatusQuote status={quoteOf} domain={domainOf(app)} />
</PostReference>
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
