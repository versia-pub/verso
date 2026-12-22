<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import { page } from "$app/state";
import { messageOf } from "../errors.ts";
import { acctOf } from "../features/profile/profile.ts";
import { useApp } from "../ui/app-context.ts";
import Button from "../ui/button.svelte";
import { ACCOUNT_GROUPS, type OverrideState, STATUS_GROUPS } from "./override-patches.ts";
import type { Overrides, OverrideTarget } from "./overrides.svelte.ts";

const PROFILE_ROUTE = "/[acct=acct]/(profile)";
const POST_ROUTE = "/[acct=acct]/[id]";

type Props = {
    overrides: Overrides;
};

const { overrides }: Props = $props();

const { store } = $derived(useApp());

const routeId = $derived(page.route.id ?? "");
const account = $derived(
    routeId.startsWith(PROFILE_ROUTE)
        ? store?.accountByAcct(acctOf(page.params.acct ?? ""))
        : undefined,
);
const postId = $derived(routeId.startsWith(POST_ROUTE) ? page.params.id : undefined);
const post = $derived(postId === undefined ? undefined : store?.status(postId));
const target = $derived<OverrideTarget | undefined>(
    account !== undefined
        ? { kind: "account", id: account.id }
        : postId === undefined
        ? undefined
        : { kind: "status", id: postId },
);
const active = $derived(target === undefined ? undefined : overrides.active(target));
const parentId = $derived(
    postId === undefined ? undefined : (post?.in_reply_to_id ?? overrides.parentOf(postId)),
);

const description = $derived.by(() => {
    if (account !== undefined) return `@${account.acct}`;
    if (postId === undefined) return undefined;

    return post === undefined ? `Post ${postId}` : `Post by @${post.account.acct}`;
});

let message = $state("");

const targetKey = $derived(target === undefined ? "" : `${target.kind}:${target.id}`);

$effect(() => {
    void targetKey;
    message = "";
});

const run = async (action: () => Promise<void>, done = ""): Promise<void> => {
    message = "";

    try {
        await action();
        message = done;
    } catch (error) {
        message = `Failed: ${messageOf(error)} Reload to clear.`;
    }
};

const toggle = (state: OverrideState): void => {
    if (target === undefined) return;

    void run(() => overrides.toggle(target, state));
};

const reset = (): void => {
    if (target === undefined || active?.size === 0) return;

    void run(() => overrides.reset(target), "Reset.");
};
</script>

<section class="states-panel" aria-labelledby="states-panel-title">
    <h3 id="states-panel-title" class="states-panel__heading">States</h3>

    {#if target === undefined || description === undefined}
        <p class="states-panel__note">
            {routeId.startsWith(PROFILE_ROUTE)
                ? "No profile loaded."
                : "Open a profile or post to override its states."}
        </p>
    {:else}
        <p class="states-panel__note">Overriding {description}</p>

        {#each target.kind === "status" ? STATUS_GROUPS : ACCOUNT_GROUPS as group (group.id)}
            <div class="states-panel__group" role="group" aria-labelledby="states-{group.id}">
                <h4 id="states-{group.id}" class="states-panel__label">{group.label}</h4>
                <div class="states-panel__toggles" data-keep-open>
                    {#each group.states as state (state.id)}
                        <Button
                            variant="soft"
                            aria-pressed={active?.has(state.id) ?? false}
                            aria-disabled={state.id === "deleted_parent" && parentId === undefined}
                            onclick={() => toggle(state.id)}
                        >
                            {#if active?.has(state.id)}<Check size={16} aria-hidden="true" />{/if}
                            {state.label}
                        </Button>
                    {/each}
                </div>
            </div>
        {/each}

        {#if target.kind === "status" && parentId === undefined}
            <p class="states-panel__note">No parent known.</p>
        {/if}

        <div class="states-panel__toggles" data-keep-open>
            <Button variant="soft" aria-disabled={active?.size === 0} onclick={reset}>Reset</Button>
        </div>
    {/if}

    <p class="states-panel__status" role="status">{message}</p>
</section>

<style>
@layer components {
    .states-panel {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
    }

    .states-panel__group {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
    }

    .states-panel__heading,
    .states-panel__label {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 700;
    }

    .states-panel__toggles {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
    }

    .states-panel__toggles :global(.button[aria-pressed="true"]) {
        --button-fill: var(--accent);
        --button-label: var(--on-accent);

        @media (forced-colors: active) {
            border: 2px solid currentColor;
        }
    }

    .states-panel__note,
    .states-panel__status {
        margin: 0;
        font-size: var(--text-sm);
        overflow-wrap: anywhere;
    }

    .states-panel__status {
        color: var(--muted);
    }
}
</style>
