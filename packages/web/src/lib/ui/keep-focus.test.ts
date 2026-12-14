import { assertEquals } from "@std/assert";
import { keepFocus } from "./keep-focus.ts";

/** An element that records focus calls and listeners, and dispatches the events it is given. */
class FakeElement extends EventTarget {
    focused = 0;
    focusOptions: FocusOptions | undefined;
    listeners = 0;
    children: FakeElement[] = [];
    inert = false;

    contains(other: unknown): boolean {
        return other === this || this.children.includes(other as FakeElement);
    }

    closest(): FakeElement | null {
        return this.inert ? this : null;
    }

    focus(options?: FocusOptions): void {
        this.focused++;
        this.focusOptions = options;
    }

    override addEventListener(type: string, listener: EventListener): void {
        this.listeners++;
        super.addEventListener(type, listener);
    }

    override removeEventListener(type: string, listener: EventListener): void {
        this.listeners--;
        super.removeEventListener(type, listener);
    }
}

const body = new FakeElement();
const fakeDocument = { activeElement: body as unknown, body };

/** Runs `test` with a `document` whose focus is `fakeDocument.activeElement`. */
const withDocument = (test: () => void | Promise<void>) => async () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, "document");
    Object.defineProperty(globalThis, "document", { value: fakeDocument, configurable: true });
    fakeDocument.activeElement = body;

    try {
        await test();
    } finally {
        if (real === undefined) delete (globalThis as { document?: unknown }).document;
        else Object.defineProperty(globalThis, "document", real);
    }
};

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

/** Attaches `keepFocus` to an element with one button, with `fallback` to fall back to. */
const setup = () => {
    const element = new FakeElement();
    const button = new FakeElement();
    element.children.push(button);
    const fallback = new FakeElement();
    const attach = () =>
        keepFocus(() => fallback as unknown as HTMLElement)(
            element as unknown as HTMLElement,
        ) as () => void;

    return { element, button, fallback, attach };
};

const focusIn = (element: FakeElement, target: FakeElement): void => {
    fakeDocument.activeElement = target;
    element.dispatchEvent(new Event("focusin"));
};

Deno.test(
    "focus moves to the fallback when the element goes while focus is inside it",
    withDocument(async () => {
        const { element, button, fallback, attach } = setup();
        const detach = attach();
        focusIn(element, button);

        fakeDocument.activeElement = body;
        detach();
        await flush();

        assertEquals(fallback.focused, 1);
        assertEquals(fallback.focusOptions, { preventScroll: true });
    }),
);

Deno.test(
    "focus moves when the page has no focused element at all after the element goes",
    withDocument(async () => {
        const { element, button, fallback, attach } = setup();
        const detach = attach();
        focusIn(element, button);

        fakeDocument.activeElement = null;
        detach();
        await flush();

        assertEquals(fallback.focused, 1);
    }),
);

Deno.test(
    "focus that moves within the element still counts as inside",
    withDocument(async () => {
        const { element, button, fallback, attach } = setup();
        const detach = attach();
        focusIn(element, button);

        element.dispatchEvent(new Event("focusout"));
        await flush();
        fakeDocument.activeElement = body;
        detach();
        await flush();

        assertEquals(fallback.focused, 1);
    }),
);

Deno.test(
    "focus moves when removing the element fires focusout before the teardown",
    withDocument(async () => {
        const { element, button, fallback, attach } = setup();
        const detach = attach();
        focusIn(element, button);

        fakeDocument.activeElement = body;
        element.dispatchEvent(new Event("focusout"));
        detach();
        await flush();

        assertEquals(fallback.focused, 1);
    }),
);

Deno.test(
    "focus blurred by the element turning inert still moves to the fallback",
    withDocument(async () => {
        const { element, button, fallback, attach } = setup();
        const detach = attach();
        focusIn(element, button);

        element.inert = true;
        fakeDocument.activeElement = body;
        element.dispatchEvent(new Event("focusout"));
        await flush();
        detach();
        await flush();

        assertEquals(fallback.focused, 1);
    }),
);

Deno.test(
    "focus already inside when attached counts as inside",
    withDocument(async () => {
        const { button, fallback, attach } = setup();
        fakeDocument.activeElement = button;
        const detach = attach();

        fakeDocument.activeElement = body;
        detach();
        await flush();

        assertEquals(fallback.focused, 1);
    }),
);

Deno.test(
    "focus that left the element before it goes stays where it is",
    withDocument(async () => {
        const { element, button, fallback, attach } = setup();
        const detach = attach();
        focusIn(element, button);

        fakeDocument.activeElement = body;
        element.dispatchEvent(new Event("focusout"));
        await flush();
        detach();
        await flush();

        assertEquals(fallback.focused, 0);
    }),
);

Deno.test(
    "focus that never entered the element stays where it is",
    withDocument(async () => {
        const { fallback, attach } = setup();
        const detach = attach();

        detach();
        await flush();

        assertEquals(fallback.focused, 0);
    }),
);

Deno.test(
    "focus that something else took during the update stays there",
    withDocument(async () => {
        const { element, button, fallback, attach } = setup();
        const detach = attach();
        focusIn(element, button);

        fakeDocument.activeElement = new FakeElement();
        detach();
        await flush();

        assertEquals(fallback.focused, 0);
    }),
);

Deno.test(
    "the teardown stops listening for focus events",
    withDocument(() => {
        const { element, attach } = setup();
        const detach = attach();

        detach();

        assertEquals(element.listeners, 0);
    }),
);
