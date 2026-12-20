import { assertEquals } from "@std/assert";
import { memoryStore } from "../testing.ts";
import {
    deviceRecord,
    parseValues,
    preferenceDefinitions,
    preferenceKeys,
    resolve,
    scopeOf,
    sections,
    valuesOfBlob,
    withValues,
} from "./mod.ts";

Deno.test("a bad value drops only its key, an unknown key is ignored and a non-object gives nothing", () => {
    const values = parseValues({
        theme: "sepia",
        accent: "#ABCDEF",
        textSize: 18,
        customCss: 3,
        hideBackgrounds: true,
        colour: "red",
    });

    assertEquals(values, { accent: "#abcdef", textSize: 18, hideBackgrounds: true });

    for (const raw of [null, undefined, "x", 3, []]) assertEquals(parseValues(raw), {});
});

Deno.test("the text size, accent and custom CSS are held to their limits", () => {
    assertEquals(parseValues({ textSize: 12 }), { textSize: 12 });
    assertEquals(parseValues({ textSize: 24 }), { textSize: 24 });

    for (const textSize of [11, 25, 16.5, "16"]) assertEquals(parseValues({ textSize }), {});
    for (const accent of ["#fff", "e6a9fe", "x#e6a9fe", "#e6a9fg", "#e6a9fe0"]) {
        assertEquals(parseValues({ accent }), {});
    }

    assertEquals(parseValues({ customCss: "a".repeat(65_536) }).customCss?.length, 65_536);
    assertEquals(parseValues({ customCss: "a".repeat(65_537) }), {});
});

Deno.test("the settings of a blob are read whatever its version, and a bad values field gives none", () => {
    assertEquals(valuesOfBlob({ version: 7, values: { theme: "dark" } }), { theme: "dark" });
    assertEquals(valuesOfBlob({ values: { theme: "light" } }), { theme: "light" });

    for (const values of [undefined, null, "x", []]) {
        assertEquals(valuesOfBlob({ version: 1, values }), {});
    }
});

Deno.test("changes are written over a copy of the blob that keeps its other fields and unknown keys", () => {
    const data = { version: 3, extra: true, values: { theme: "dark", later: { a: 1 } } };

    const next = withValues(data, { theme: "light", textSize: 20 });

    assertEquals(next, {
        version: 3,
        extra: true,
        values: { theme: "light", later: { a: 1 }, textSize: 20 },
    });
    assertEquals(data.values, { theme: "dark", later: { a: 1 } });
});

Deno.test("a blob without a numeric version or object values gets version 1 and the changes", () => {
    assertEquals(withValues({}, { theme: "dark" }), { version: 1, values: { theme: "dark" } });
    assertEquals(withValues({ version: "2", values: [1] }, { accent: "#000000" }), {
        version: 1,
        values: { accent: "#000000" },
    });
});

Deno.test("the device record drops bad entries one by one and reads junk as empty", () => {
    const store = memoryStore({
        "verso.preferences": JSON.stringify({
            scopes: { theme: "all", accent: "everywhere", unknown: "all" },
            values: { theme: "dark", textSize: 99 },
        }),
    });

    assertEquals(deviceRecord(store).get(), {
        scopes: { theme: "all" },
        values: { theme: "dark" },
    });

    for (const raw of ["{", "null", "[]", '{"scopes":3,"values":"x"}']) {
        store.setItem("verso.preferences", raw);
        assertEquals(deviceRecord(store).get(), { scopes: {}, values: {} });
    }
});

Deno.test("the device record is kept under one key and read back", () => {
    const store = memoryStore();

    deviceRecord(store).set({ scopes: { accent: "device" }, values: { accent: "#123456" } });

    assertEquals(
        JSON.parse(store.items.get("verso.preferences") ?? ""),
        { scopes: { accent: "device" }, values: { accent: "#123456" } },
    );
});

Deno.test("a setting's scope is the device's choice or its default", () => {
    assertEquals(scopeOf("theme", { scopes: {}, values: {} }), preferenceDefinitions.theme.scope);
    assertEquals(scopeOf("theme", { scopes: { theme: "all" }, values: {} }), "all");
    assertEquals(scopeOf("accent", { scopes: {}, values: {} }), "all");
});

Deno.test("a device scope or a signed-out visitor reads the device value, else the synced one", () => {
    const device = { accent: "#111111" };
    const synced = { accent: "#222222" };

    assertEquals(resolve("accent", { scope: "device", device, synced, signedIn: true }), "#111111");
    assertEquals(resolve("accent", { scope: "all", device, synced, signedIn: false }), "#111111");
    assertEquals(resolve("accent", { scope: "all", device, synced, signedIn: true }), "#222222");
});

Deno.test("a missing value falls back to the default, not to the other source", () => {
    const state = { device: { theme: "dark" as const }, synced: {} };

    assertEquals(
        resolve("theme", { ...state, scope: "all", signedIn: true }),
        preferenceDefinitions.theme.default,
    );
    assertEquals(
        resolve("textSize", { ...state, scope: "device", signedIn: false }),
        preferenceDefinitions.textSize.default,
    );
});

Deno.test("a setting with no stored scope is kept on every device unless its default says otherwise", () => {
    const empty = { scopes: {}, values: {} };

    assertEquals(scopeOf("hideBackgrounds", empty), "all");
    assertEquals(scopeOf("theme", empty), "device");
});

Deno.test("no setting is defined in two sections", () => {
    const defined = sections.flatMap((section) => Object.keys(section));

    assertEquals(new Set(defined).size, defined.length);
    assertEquals(defined.length, preferenceKeys.length);
});
