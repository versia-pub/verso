<script lang="ts">
import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
import Avatar from "../../ui/avatar.svelte";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { nameOf } from "../../ui/status/name.ts";
import { replyExcerpt } from "../compose/reply-excerpt.ts";
import type { ReportTarget } from "./report.ts";

type Props = {
    target: ReportTarget;
    /** The id, for the dialog it describes. */
    id: string;
};

let { target, id }: Props = $props();

const name = $derived(nameOf(target.account));
const excerpt = $derived(target.post === undefined ? undefined : replyExcerpt(target.post));
</script>

<div class="report-subject" {id}>
    <Avatar {name} src={target.account.avatar_static} size={36} />
    <div class="report-subject__text">
        <p class="report-subject__who">
            <span class="report-subject__name">
                <EmojiText text={name} emojis={target.account.emojis} />
            </span>
            <span class="report-subject__handle"><bdi>@{target.account.acct}</bdi></span>
        </p>
        <!-- An element with a `dir` doesn't count towards the direction of the text around it. -->
        {#if excerpt?.warning !== undefined}
            <p class="report-subject__excerpt" dir="auto">
                <TriangleAlert size={16} aria-hidden="true" class="report-subject__warning" /><span
                    class="visually-hidden" dir="ltr">Content warning: </span>{excerpt.warning}
            </p>
        {:else if excerpt !== undefined && excerpt.text !== ""}
            <p class="report-subject__excerpt" dir="auto">{excerpt.text}</p>
        {/if}
    </div>
</div>

<style>
@layer components {
    .report-subject {
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);
        padding: var(--space-3);
        border-radius: var(--radius-md);
        background: var(--soft);
        font-size: var(--text-meta);
    }

    .report-subject__text {
        flex: 1;
        min-inline-size: 0;
    }

    .report-subject__who {
        display: flex;
        flex-wrap: wrap;
        column-gap: var(--space-2);
        margin: 0;
        overflow-wrap: anywhere;
    }

    .report-subject__name {
        min-inline-size: 0;
        font-family: var(--font-display);
        font-weight: 600;
    }

    .report-subject__handle {
        min-inline-size: 0;
        color: var(--muted);
    }

    .report-subject__excerpt {
        display: -webkit-box;
        margin: 0;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        overflow-wrap: anywhere;

        & :global(.report-subject__warning) {
            display: inline;
            margin-inline-end: var(--space-1);
            vertical-align: -2px;
        }
    }
}
</style>
