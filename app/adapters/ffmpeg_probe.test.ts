import { assertEquals } from "@std/assert";
import { sourceOf } from "./ffmpeg_probe.ts";

const probe = (...streams: Record<string, unknown>[]) =>
    JSON.stringify({
        format: { format_name: "matroska,webm" },
        streams: streams.map((stream, index) => ({ index, ...stream })),
    });

const video = { codec_type: "video", width: 40, height: 30 };

/** Changes to a 40×30 video stream, then its width, height, squareness and rotation. */
const sizes: [Record<string, unknown>, number, number, boolean, boolean][] = [
    [{}, 40, 30, true, false],
    [{ sample_aspect_ratio: "0:1" }, 40, 30, true, false],
    [{ sample_aspect_ratio: "2:1" }, 80, 30, false, false],
    [{ side_data_list: [{ rotation: -90 }] }, 30, 40, true, true],
    [{ side_data_list: [{}, { rotation: 180 }] }, 40, 30, true, true],
    [{ sample_aspect_ratio: "2:1", side_data_list: [{ rotation: 90 }] }, 30, 80, false, true],
];

Deno.test("a video's size is as displayed, with square pixels and turned upright", () => {
    for (const [changes, ...expected] of sizes) {
        const stream = sourceOf(probe({ ...video, ...changes }))?.video;

        assertEquals(
            [stream?.width, stream?.height, stream?.square, stream?.rotated],
            expected,
            JSON.stringify(changes),
        );
    }
});

Deno.test("an attached picture is cover art rather than video, and no duration is made up", () => {
    const source = sourceOf(probe(
        { ...video, disposition: { attached_pic: 1 } },
        { codec_type: "audio", codec_name: "flac" },
        { codec_type: "audio", codec_name: "mp3" },
    ));

    assertEquals(
        [source?.video, source?.cover, source?.audio?.codec, source?.duration],
        [undefined, 0, "flac", undefined],
    );
});

Deno.test("a file with only a picture has no source", () => {
    assertEquals(sourceOf(probe({ ...video, disposition: { attached_pic: 1 } })), undefined);
});
