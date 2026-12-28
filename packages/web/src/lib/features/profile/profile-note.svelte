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
let saving = false;

// A refused save puts the stored note back, and the draft stays so the next blur tries again.
$effect(() => {
    const note = relationship.note;
    if (!focused && !saving && !failed) draft = note;
});

$effect(() => () => clearTimeout(timer));

const save = async (): Promise<void> => {
    focused = false;
    if (saving) return;

    const sent = draft.trim() === "" ? "" : draft;
    if (sent === relationship.note) {
        if (sent === "") onempty?.();
        return;
    }

    failed = false;
    saving = true;

    const ok = await app.toasts.act(
        app.relationships?.note(account.id, sent),
        "Couldn't save your note. Try again.",
    );
    saving = false;
    if (!ok) {
        failed = true;
        return;
    }

    saved = true;
    announce("Note saved");
    clearTimeout(timer);
    timer = setTimeout(() => (saved = false), 2000);
    if (sent === "") onempty?.();
    else if (!focused) await save();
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
