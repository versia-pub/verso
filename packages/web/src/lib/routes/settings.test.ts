import { assertEquals } from "@std/assert";
import {
    cardSections,
    groupSections,
    sectionById,
    sectionIdOf,
    settingsSections,
    settingsTopBar,
    visibleSections,
} from "./settings.ts";

const ids = (sections: readonly { readonly id: string }[]): string[] =>
    sections.map(({ id }) => id);

Deno.test("a section needing a permission shows only to a viewer who has it", () => {
    assertEquals(ids(visibleSections(settingsSections, { permissions: ["reports"] }, [])), [
        "appearance",
        "reports",
    ]);
    assertEquals(ids(visibleSections(settingsSections, { permissions: [] }, ["reports"])), [
        "appearance",
    ]);
});

Deno.test("a signed-out visitor has the instance's anonymous permissions", () => {
    assertEquals(ids(visibleSections(settingsSections, undefined, ["reports"])), [
        "appearance",
        "reports",
    ]);
    assertEquals(ids(visibleSections(settingsSections, undefined, [])), ["appearance"]);
});

Deno.test("groups with no visible section are left out, and the rest keep their order", () => {
    const visible = visibleSections(settingsSections, { permissions: [] }, []);

    assertEquals(groupSections(visible).map(({ id }) => id), ["you"]);
    assertEquals(groupSections(settingsSections).map(({ id }) => id), ["you", "instance"]);
    assertEquals(groupSections([]), []);
});

Deno.test("a section is found by its id unless it only links elsewhere", () => {
    assertEquals(sectionById(settingsSections, "appearance")?.label, "Appearance");
    assertEquals(sectionById(settingsSections, "reports"), undefined);
    assertEquals(sectionById(settingsSections, "nope"), undefined);
});

Deno.test("a section's id is the segment after /settings", () => {
    assertEquals(sectionIdOf("/settings/appearance"), "appearance");
    assertEquals(sectionIdOf("/settings/appearance/"), "appearance");
    assertEquals(sectionIdOf("/settings"), undefined);
    assertEquals(sectionIdOf("/settings/a/b"), undefined);
    assertEquals(sectionIdOf("/lists/appearance"), undefined);
});

Deno.test("the cards are the sections that don't link elsewhere, in order", () => {
    assertEquals(ids(cardSections(settingsSections)), ["appearance"]);
    assertEquals(ids(cardSections(visibleSections(settingsSections, undefined, []))), [
        "appearance",
    ]);
    assertEquals(cardSections([]), []);
});

Deno.test("the phone's top bar says Settings on the list and the section on a section's page", () => {
    assertEquals(settingsTopBar("/settings"), { title: "Settings" });
    assertEquals(settingsTopBar("/settings/appearance"), {
        title: "Appearance",
        back: { href: "/settings", label: "Back to Settings" },
    });
    assertEquals(settingsTopBar("/settings/nope"), { title: "Settings" });
});
