<script lang="ts">
import Lock from "@lucide/svelte/icons/lock";
import { untrack } from "svelte";
import type { Account, Relationship } from "../../api/mod.ts";
import { announce } from "../../ui/announce.svelte.ts";
import { useApp } from "../../ui/app-context.ts";

type Props = {
    account: Pick<Account, "id">;
    relationship: Relationship;
    /** Puts the cursor in the field when it appears. */
    autofocus?: boolean;
    /** Called once an emptied note is saved, so the page can hide the field. */
    onempty?: () => void;
};

let { account, relationship, autofocus = false, onempty }: Props = $props();

const app = useApp();
const id = $props.id();

let draft = $state(untrack(() => relationship.note));
let saved = $state(false);
let timer: ReturnType<typeof setTimeout> | undefined;
// Not state: they only decide whether a later change of the stored note is copied into the draft.
let focused = false;
let failed = false;
let sending: Promise<void> | undefined;

// A refused save puts the stored note back, and the draft stays so the next blur tries again.
$effect(() => {
    const note = relationship.note;
    if (!focused && sending === undefined && !failed) draft = note;
});

$effect(() => () => clearTimeout(timer));

const typed = (): string => draft.trim() === "" ? "" : draft;

/** Saves what the field holds as the note of the account `id`. */
const put = async (id: string): Promise<void> => {
    failed = false;
    const sent = typed();

    try {
        await app.relationships?.note(id, sent);
    } catch (thrown) {
        failed = true;
        throw thrown;
    }

    saved = true;
    announce("Note saved");
    clearTimeout(timer);
    timer = setTimeout(() => (saved = false), 2000);
    if (sent === "") onempty?.();
    // It was changed and left while it was on its way.
    else if (!focused && typed() !== sent) await put(id);
};

/** `put`, or the one already running, so that a Retry and leaving the field don't both send. */
const send = (id: string): Promise<void> => sending ??= put(id).finally(() => sending = undefined);

const save = (): void => {
    focused = false;
    if (sending !== undefined) return;
    const sent = typed();
    if (sent === relationship.note) {
        if (sent === "") onempty?.();
        return;
    }

    const { id } = account;
    void app.toasts.act(() => send(id), { what: "save your note", id });
};

const focus = (field: HTMLTextAreaElement): void => {
    if (autofocus) field.focus();
};
</script>

<div class="profile-note">
    <div class="profile-note__head">
        <label class="profile-note__label" for="{id}-note">
            <Lock size={16} aria-hidden="true" />
            Note, only you see it
        </label>
        <span class="profile-note__saved" aria-hidden="true">{saved ? "Saved" : ""}</span>
    </div>
    <textarea
        id="{id}-note"
        class="profile-note__input"
        rows="1"
        maxlength="2000"
        dir="auto"
        placeholder="Add a note"
        bind:value={draft}
        onfocus={() => (focused = true)}
        onblur={save}
        {@attach focus}
    ></textarea>
</div>

<style>
@layer components {
    .profile-note {
        display: grid;
        gap: var(--space-1);
    }

    .profile-note__head {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        color: var(--muted);
    }

    .profile-note__label {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
    }

    .profile-note__input {
        box-sizing: border-box;
        /* Padding keeps the focus ring off the text, and the margin keeps the text in line with the bio. */
        inline-size: calc(100% + 2 * var(--space-2));
        margin-inline: calc(-1 * var(--space-2));
        padding: var(--space-1) var(--space-2);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        field-sizing: content;
        resize: none;
        overflow-wrap: anywhere;

        @media (pointer: coarse) {
            padding-block: calc((var(--size-touch) - 1lh) / 2);
        }

        &::placeholder {
            color: var(--muted);
        }
    }
}
</style>
