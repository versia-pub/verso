import { assert, assertStrictEquals } from "@std/assert";
import { mediaHelp } from "./media-help.ts";

Deno.test("every type of media, and an unknown one, gets an example and tips", () => {
    for (const type of ["image", "gifv", "video", "audio", "unknown", "file"]) {
        const { placeholder, tips } = mediaHelp(type);

        assert(placeholder !== "", type);
        assert(tips.length > 0, type);
    }
});

Deno.test("a GIF is helped like an image, and audio and video each in their own way", () => {
    assertStrictEquals(mediaHelp("gifv"), mediaHelp("image"));
    assert(mediaHelp("video") !== mediaHelp("image"));
    assert(mediaHelp("audio") !== mediaHelp("video"));
    assert(mediaHelp("unknown") !== mediaHelp("image"));
});
