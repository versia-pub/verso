<script lang="ts">
import type { Snippet } from "svelte";
import { type Attachment, createAttachmentKey } from "svelte/attachments";
import { type MenuRole, type MenuTriggerProps, setMenu } from "./menu-context.ts";

type Props = {
    /** `dialog` for content that holds more than items, like a form. */
    role?: MenuRole;
    /** Receives the props to spread on the button that opens the menu. */
    children: Snippet<[MenuTriggerProps]>;
};

let { role = "menu", children }: Props = $props();

const uid = $props.id();
const id = `${uid}-menu`;
const anchor = `--menu-${uid.replaceAll(/[^a-z0-9]/gi, "")}`;

let open = $state(false);
let triggerElement: HTMLElement | undefined;

const track: Attachment<HTMLElement> = (element) => {
    triggerElement = element;

    return () => {
        if (triggerElement === element) triggerElement = undefined;
    };
};

const trigger: MenuTriggerProps = {
    popovertarget: id,
    get "aria-haspopup"() {
        return role;
    },
    get "aria-expanded"() {
        return open;
    },
    style: `anchor-name: ${anchor}`,
    [createAttachmentKey()]: track,
};

setMenu({
    id,
    anchor,
    get role() {
        return role;
    },
    trigger,
    setOpen: (value) => {
        open = value;
    },
    focusTrigger: () => triggerElement?.focus(),
});
</script>

{@render children(trigger)}
