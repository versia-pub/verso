import { assertEquals } from "@std/assert";
import {
    afterRelease,
    menuOnRightClick,
    popoverOpen,
    rightClickOpens,
    tapOpens,
    tapTarget,
} from "./tap.ts";

const plain = { button: 0, insideInteractive: false, hasSelection: false, dismissing: false };
const mods = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

Deno.test("tapOpens opens on a plain primary click", () => {
    assertEquals(tapOpens(plain), true);
});

Deno.test("tapOpens ignores other buttons, interactive targets and selections", () => {
    assertEquals(tapOpens({ ...plain, button: 1 }), false);
    assertEquals(tapOpens({ ...plain, insideInteractive: true }), false);
    assertEquals(tapOpens({ ...plain, hasSelection: true }), false);
});

Deno.test("a click that closes an open popover doesn't also open the post", () => {
    const open = { querySelector: () => ({}) as Element };
    const closed = { querySelector: () => null };

    assertEquals([popoverOpen(open), popoverOpen(closed)], [true, false]);
    assertEquals(tapOpens({ ...plain, dismissing: true }), false);
});

Deno.test("only a popover that a press outside closes counts as open", () => {
    let asked = "";

    popoverOpen({
        querySelector: (selector: string) => {
            asked = selector;

            return null;
        },
    });

    assertEquals(asked, "[popover=auto]:popover-open");
});

Deno.test("tapTarget picks the tab by modifier", () => {
    assertEquals(tapTarget(mods), "here");
    assertEquals(tapTarget({ ...mods, ctrlKey: true }), "tab");
    assertEquals(tapTarget({ ...mods, metaKey: true }), "tab");
    assertEquals(tapTarget({ ...mods, shiftKey: true }), "none");
    assertEquals(tapTarget({ ...mods, altKey: true }), "none");
});

const rightClick = {
    shiftKey: false,
    insideInteractive: false,
    hasSelection: false,
    pointerType: "mouse",
    canHover: true,
    hasMenu: true,
};

Deno.test("a right-click opens the menu, unless something needs the browser's", () => {
    const table = [
        [{}, true],
        [{ shiftKey: true }, false],
        [{ insideInteractive: true }, false],
        [{ hasSelection: true }, false],
        [{ hasMenu: false }, false],
        [{ pointerType: "touch" }, false],
        [{ pointerType: "pen" }, false],
        [{ pointerType: "mouse", canHover: false }, true],
        [{ pointerType: undefined }, true],
        [{ pointerType: "" }, true],
        [{ pointerType: undefined, canHover: false }, false],
        [{ pointerType: "", canHover: false }, false],
    ] as const;

    for (const [fields, opens] of table) {
        const click = { ...rightClick, ...fields };

        assertEquals(rightClickOpens(click), opens, JSON.stringify(fields));
    }
});

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

Deno.test("with no button held the menu opens at once, and not again on a release", async () => {
    const page = new EventTarget();
    let opened = 0;

    afterRelease(0, page, () => opened++);
    const atOnce = opened;
    page.dispatchEvent(new Event("pointerup"));
    await tick();

    assertEquals([atOnce, opened], [1, 1]);
});

Deno.test("the release is seen even if something on the page stops it", () => {
    const captured: unknown[] = [];
    const page = Object.assign(new EventTarget(), {
        addEventListener: (_: string, __: unknown, options: AddEventListenerOptions) =>
            captured.push(options.capture),
    });

    afterRelease(2, page, () => {});

    assertEquals(captured, [true, true]);
});

Deno.test("with a button held the menu opens once, after the release", async () => {
    const page = new EventTarget();
    let opened = 0;

    afterRelease(2, page, () => opened++);
    const held = opened;
    page.dispatchEvent(new Event("pointerup"));
    const released = opened;
    await tick();
    page.dispatchEvent(new Event("pointerup"));
    await tick();

    assertEquals([held, released, opened], [0, 0, 1]);
});

Deno.test("a cancelled press doesn't open the menu", async () => {
    const page = new EventTarget();
    let opened = 0;

    afterRelease(2, page, () => opened++);
    page.dispatchEvent(new Event("pointercancel"));
    page.dispatchEvent(new Event("pointerup"));
    await tick();

    assertEquals(opened, 0);
});

/**
 * A card with `menuOnRightClick`, over a stand-in for the parts of the page it reads: a mouse and
 * `selection.text` selected inside the card.
 */
const rightClickable = (hasMenu = true) => {
    const selection = { text: "" };
    Object.assign(globalThis, {
        Element: class {},
        matchMedia: () => ({ matches: true }),
        getSelection: () => ({
            isCollapsed: selection.text === "",
            toString: () => selection.text,
            containsNode: () => true,
            removeAllRanges: () => selection.text = "",
        }),
    });
    const card = Object.assign(new EventTarget(), { contains: () => true });
    const opened: number[][] = [];
    const openAt = (x: number, y: number) => void opened.push([x, y]);
    const attach = menuOnRightClick(hasMenu ? openAt : undefined);
    const stop = attach(card as unknown as HTMLElement);
    const press = () => card.dispatchEvent(new Event("pointerdown"));
    /** Right-clicks the card, and tells whether the browser's menu was prevented. */
    const click = (fields: { shiftKey?: boolean; buttons?: number } = {}): boolean => {
        const event = Object.assign(new Event("contextmenu", { cancelable: true }), {
            shiftKey: false,
            button: 2,
            buttons: 0,
            clientX: 5,
            clientY: 7,
            pointerType: "mouse",
            ...fields,
        });
        card.dispatchEvent(event);

        return event.defaultPrevented;
    };

    return { selection, opened, press, click, stop: () => stop?.() };
};

Deno.test("a right-click that opens the menu opens it at the pointer, not the browser's", () => {
    const { opened, press, click } = rightClickable();
    press();

    const prevented = click();

    assertEquals([prevented, opened], [true, [[5, 7]]]);
});

Deno.test("a right-click left to the browser is neither prevented nor opens", () => {
    const shifted = rightClickable();
    const without = rightClickable(false);

    const prevented = [shifted.click({ shiftKey: true }), without.click()];

    assertEquals(prevented, [false, false]);
    assertEquals([shifted.opened, without.opened], [[], []]);
});

Deno.test("text selected before the press keeps the browser's menu and stays selected", () => {
    const { selection, opened, press, click } = rightClickable();
    selection.text = "Hello";
    press();

    const prevented = click();

    assertEquals([prevented, opened, selection.text], [false, [], "Hello"]);
});

Deno.test("the word a right-click selects doesn't stop the menu, and is unselected", () => {
    const { selection, opened, press, click } = rightClickable();
    press();
    selection.text = "Hello";

    const prevented = click();

    assertEquals([prevented, opened.length, selection.text], [true, 1, ""]);
});

Deno.test("a right-click with the button held opens the menu only after the release", async () => {
    const { opened, press, click } = rightClickable();
    press();

    const prevented = click({ buttons: 2 });
    const held = opened.length;
    globalThis.dispatchEvent(new Event("pointerup"));
    await tick();

    assertEquals([prevented, held, opened], [true, 0, [[5, 7]]]);
});

Deno.test("a selection at an earlier press doesn't stop a menu asked for by keyboard", () => {
    const { selection, press, click } = rightClickable();
    selection.text = "Hello";
    press();
    click();
    selection.text = "";

    const prevented = click();

    assertEquals(prevented, true);
});

Deno.test("a card that is gone leaves right-clicks to the browser", () => {
    const { opened, click, stop } = rightClickable();

    stop();
    const prevented = click();

    assertEquals([prevented, opened], [false, []]);
});
