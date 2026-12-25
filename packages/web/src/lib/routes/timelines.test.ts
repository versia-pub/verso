import { assertEquals } from "@std/assert";
import { timelineLabel, visibleTimelines } from "./timelines.ts";

const hrefs = (signedIn: boolean): string[] => visibleTimelines(signedIn).map(({ href }) => href);

Deno.test("a signed-in viewer can switch between Home, Local and Federated, in that order", () => {
    assertEquals(hrefs(true), ["/", "/explore/local", "/explore/federated"]);
});

Deno.test("a timeline is labelled by its href, and any other page has no label", () => {
    assertEquals(timelineLabel("/explore/federated"), "Federated");
    assertEquals(timelineLabel("/explore/search"), undefined);
});

Deno.test("a signed-out visitor gets only Local and Federated", () => {
    assertEquals(hrefs(false), ["/explore/local", "/explore/federated"]);
});
