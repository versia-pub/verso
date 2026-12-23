import { assert, assertEquals, assertRejects } from "@std/assert";
import type { PlayableRefusal } from "../kernel/playable.ts";
import {
    animAvif,
    h264Mp4,
    madeByFfmpeg,
    silenceMp3,
    testSource,
    vp9Webm,
} from "../testing/playable_samples.ts";
import { type FfmpegOptions, ffmpegPlayable } from "./ffmpeg_playable.ts";

const processor = (options: Partial<FfmpegOptions> = {}) =>
    ffmpegPlayable({ maxPixels: 8_294_400, ...options });

/** Why `bytes` are refused, or `undefined` if they aren't, which `inspect` must agree on. */
const refusalOf = async (bytes: Uint8Array, options: Partial<FfmpegOptions> = {}) => {
    const directory = await Deno.makeTempDir();
    try {
        const { process, inspect } = processor({ ...options, directory });
        const processed = await process(ReadableStream.from([bytes]));
        if (processed.ok) await processed.playable[Symbol.asyncDispose]();
        const inspected = await inspect(ReadableStream.from([bytes]));

        const reason = processed.ok ? undefined : processed.reason;
        assertEquals(inspected.ok ? undefined : inspected.reason, reason);
        assertEquals([...Deno.readDirSync(directory)], []);

        return reason;
    } finally {
        await Deno.remove(directory, { recursive: true });
    }
};

const text = (value: string) => new TextEncoder().encode(value);

/** Bytes which look random, the same on every run. */
const noise = () => {
    let seed = 1;
    return new Uint8Array(100_000).map(() => (seed = (seed * 48_271) % 2_147_483_647) >> 8);
};

const cutBeforeIndex = async () => {
    const whole = await h264Mp4();

    return whole.subarray(0, whole.length / 2);
};

const onlySubtitles = () =>
    madeByFfmpeg(
        "out.mkv",
        ["-f", "srt", "-i", "0", "-c", "copy"],
        [text("1\n00:00:00,000 --> 00:00:01,000\nHello\n")],
    );

const noStreams = () =>
    new Uint8Array([
        ...[0, 0, 0, 16, ...text("ftypisom"), 0, 0, 0, 0],
        ...[0, 0, 0, 8, ...text("moov")],
    ]);

const noFrames = async () => {
    const damaged = await h264Mp4();
    const data = new TextDecoder("latin1").decode(damaged).indexOf("mdat") + 4;
    const length = new DataView(damaged.buffer).getUint32(data - 8) - 8;

    return damaged.fill(0, data, data + length);
};

const stretched = () =>
    madeByFfmpeg("out.webm", ["-i", "0", "-c", "copy", "-aspect", "100:1"], [vp9Webm]);

const hls = "#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nvideo.ts\n#EXT-X-ENDLIST\n";

const y4m = "YUV4MPEG2 W2 H2 F1:1 C420jpeg\nFRAME\nAAAAAA";

const refusals: [
    string,
    PlayableRefusal,
    () => Uint8Array | Promise<Uint8Array>,
    Partial<FfmpegOptions>?,
][] = [
    ["nothing", "unsupported", () => new Uint8Array()],
    ["random bytes", "unsupported", noise],
    ["TypeScript", "unsupported", () => text("export const movie = (): string => `.ts`;\n")],
    ["an HLS playlist", "unsupported", () => text(hls)],
    ["a concat list", "unsupported", () => text("ffconcat version 1.0\nfile 'upload'\n")],
    ["a format Verso doesn't read", "unsupported", () => text(y4m)],
    ["an animated AVIF", "unsupported", () => animAvif],
    ["an MP4 cut off before its index", "broken", cutBeforeIndex],
    ["a video file with only subtitles", "broken", onlySubtitles],
    ["an MP4 with no streams", "broken", noStreams],
    ["a video none of whose frames can be read", "broken", noFrames],
    // ffprobe fails on H.264 over the limit, and gives VP9 no size.
    ["H.264 over the pixels that may be read", "broken", h264Mp4, { maxInputPixels: 100 }],
    ["VP9 over the pixels that may be read", "broken", () => vp9Webm, { maxInputPixels: 100 }],
    ["a video stretched past the limit", "too-large", stretched, { maxInputPixels: 2000 }],
];

for (const [name, reason, sample, options] of refusals) {
    Deno.test(`${name} is refused as ${reason}`, async () => {
        assertEquals(await refusalOf(await sample(), options), reason);
    });
}

Deno.test("a video that takes too long to convert is too large, and leaves nothing", async () => {
    const slow = await madeByFfmpeg("out.avi", [
        ...testSource({ size: "640x480", sound: false }),
        ...["-c:v", "mpeg4"],
    ]);
    const directory = await Deno.makeTempDir();
    try {
        const { process } = processor({ convertTimeoutMs: 1, directory });

        const result = await process(ReadableStream.from([slow]));

        assertEquals(result, { ok: false, reason: "too-large" });
        assertEquals([...Deno.readDirSync(directory)], []);
    } finally {
        await Deno.remove(directory, { recursive: true });
    }
});

Deno.test("what is processed stays on disk until it is disposed of", async () => {
    const directory = await Deno.makeTempDir();
    try {
        const result = await processor({ directory }).process(
            ReadableStream.from([silenceMp3]),
        );
        assert(result.ok);
        assertEquals([...Deno.readDirSync(directory)].length, 1);

        await result.playable[Symbol.asyncDispose]();

        assertEquals([...Deno.readDirSync(directory)], []);
    } finally {
        await Deno.remove(directory, { recursive: true });
    }
});

Deno.test("an upload that stops short of arriving throws, and leaves nothing", async () => {
    const directory = await Deno.makeTempDir();
    try {
        const stream = new ReadableStream<Uint8Array>({
            start: (controller) => controller.error(new Error("Connection lost")),
        });

        await assertRejects(
            () => processor({ directory }).process(stream),
            Error,
            "Connection lost",
        );

        assertEquals([...Deno.readDirSync(directory)], []);
    } finally {
        await Deno.remove(directory, { recursive: true });
    }
});
