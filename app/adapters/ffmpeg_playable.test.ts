import { assert, assertEquals } from "@std/assert";
import { decode } from "fast-png";
import { fileKeyOf } from "../kernel/files.ts";
import {
    av1AacMp4,
    av1Mp4,
    flacWithCover,
    h264Mp4,
    hevcMov,
    madeByFfmpeg,
    oggTone,
    probed,
    silenceMp3,
    silentMp4,
    testSource,
    vp8SilentWebm,
    vp9Webm,
    wavTone,
} from "../testing/playable_samples.ts";
import { type FfmpegOptions, ffmpegPlayable } from "./ffmpeg_playable.ts";

const processor = (options: Partial<FfmpegOptions> = {}) =>
    ffmpegPlayable({ maxPixels: 8_294_400, ...options });

/** Processes `bytes`, which must be accepted, and reads the file that comes out. */
const processed = async (bytes: Uint8Array, options: Partial<FfmpegOptions> = {}) => {
    const result = await processor(options).process(ReadableStream.from([bytes]));
    if (!result.ok) throw new Error(`Refused as ${result.reason}`);

    await using playable = result.playable;
    const output = await new Response(await playable.file.open()).bytes();

    return { ...playable, output, ...await probed(output) };
};

const sizeOf = (png: Uint8Array | undefined): readonly number[] => {
    assert(png);
    const { width, height } = decode(png);

    return [width, height];
};

const codecs = ({ streams }: Awaited<ReturnType<typeof processed>>) =>
    streams.map((stream) => stream.codec_name);

const contains = (bytes: Uint8Array, text: string) =>
    new TextDecoder("latin1").decode(bytes).includes(text);

const assertLeftOut = (sample: Uint8Array, output: Uint8Array, texts: readonly string[]) => {
    for (const text of texts) {
        assert(contains(sample, text), `the sample has ${text}`);
        assert(!contains(output, text), `the output has ${text}`);
    }
};

/** A file made from `bytes` by copying its streams, with ffmpeg's `before` and `after`. */
const remade = (name: string, bytes: Uint8Array, after: string[] = [], before: string[] = []) =>
    madeByFfmpeg(name, [...before, "-i", "0", "-c", "copy", ...after], [bytes]);

/** A silent `size` video in `codec`. */
const silent = (codec: string, size: string, pixelFormat = "yuv420p") => () =>
    madeByFfmpeg("out.avi", [
        ...testSource({ size, sound: false }),
        ...["-c:v", codec, "-pix_fmt", pixelFormat],
    ]);

const chapter = ";FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=500\ntitle=INTRO\n";

/** A tagged H.264 file, in QuickTime since MP4 keeps a location as numbers. */
const taggedMov = async () => {
    const mov = await madeByFfmpeg("out.mov", [
        ...["-f", "ffmetadata", "-i", "0", ...testSource()],
        ...["-c:v", "libx264", "-c:a", "aac", "-metadata", "title=SECRET"],
        ...["-metadata", "location=+48.8584+002.2945/"],
        ...["-metadata", "creation_time=2020-01-02T03:04:05Z"],
    ], [new TextEncoder().encode(chapter)]);
    assert((await probed(mov)).format.tags?.creation_time);

    return mov;
};

/** A sample, what it becomes, and the metadata it has which that doesn't. */
const videos = [
    ["HEVC", () => hevcMov, "video/mp4", ["h264", "aac"], ["Lavf63.16.100", "x265"]],
    ["H.264", taggedMov, "video/mp4", ["h264", "aac"], ["SECRET", "+48.8584", "Lavf6", "INTRO"]],
    [
        "VP9 and Opus",
        () => vp9Webm,
        "video/webm",
        ["vp9", "opus"],
        ["SECRET", "Lavf63.16.100", "libvpx-vp9"],
    ],
    ["silent VP8", () => vp8SilentWebm, "video/webm", ["vp8"], ["Lavf63.16.100", "libvpx"]],
    [
        "AV1 and Opus",
        () => av1Mp4,
        "video/webm",
        ["av1", "opus"],
        ["Lavf63.16.100", "libaom-av1"],
    ],
    [
        "AV1 and AAC",
        () => av1AacMp4,
        "video/mp4",
        ["av1", "aac"],
        ["Lavf63.16.100", "libaom-av1"],
    ],
] as const;

for (const [name, sample, mediaType, expected, texts] of videos) {
    Deno.test(`a ${name} video is made ready to play, without metadata`, async () => {
        const bytes = await sample();

        const video = await processed(bytes);

        assertEquals([video.kind, video.mediaType, codecs(video)], ["video", mediaType, expected]);
        assertEquals<unknown>([video.width, video.height], sizeOf(video.still));
        assert(video.duration !== undefined && video.duration > 0);
        assertEquals(video.file.size, video.output.length);
        assertEquals(video.file.sha256, await fileKeyOf(video.output));
        assertEquals(video.format.tags?.creation_time, undefined);
        assertLeftOut(bytes, video.output, texts);
    });
}

const sounds = [
    ["MP3", () => silenceMp3, "audio/mpeg", "mp3", ["SECRET", "Lavf63.16.100", "Lavc63.24"]],
    ["Ogg", oggTone, "audio/ogg", "vorbis", []],
    ["WAV", wavTone, "audio/wav", "pcm_s16le", []],
    [
        "raw AAC",
        async () => madeByFfmpeg("out.aac", ["-i", "0", "-vn", "-c", "copy"], [await h264Mp4()]),
        "audio/mp4",
        "aac",
        [],
    ],
    ["WebM audio", () => remade("out.webm", vp9Webm, ["-vn"]), "audio/webm", "opus", []],
    [
        "AIFF",
        async () => madeByFfmpeg("out.aiff", ["-i", "0"], [await wavTone()]),
        "audio/mp4",
        "aac",
        [],
    ],
] as const;

for (const [name, sample, mediaType, codec, texts] of sounds) {
    Deno.test(`a ${name} file is made ready to play, without metadata`, async () => {
        const bytes = await sample();

        const audio = await processed(bytes);

        assertEquals([audio.kind, audio.mediaType, codecs(audio)], ["audio", mediaType, [codec]]);
        assertEquals([audio.width, audio.height], [undefined, undefined]);
        assert(audio.duration !== undefined && audio.duration > 0);
        assertLeftOut(bytes, audio.output, texts);
    });
}

/** A video, options, then the displayed size, pixel shape and rotation of what it becomes. */
const sizes: [
    string,
    () => Promise<Uint8Array>,
    Partial<FfmpegOptions>,
    number[],
    string,
    number?,
][] = [
    [
        "a rotated H.264 video",
        async () => remade("out.mp4", await silentMp4(), [], ["-display_rotation", "90"]),
        {},
        [48, 64],
        "1:1",
        90,
    ],
    [
        "a rotated AV1 video",
        () => remade("out.mp4", av1Mp4, [], ["-display_rotation", "90"]),
        {},
        [24, 32],
        "1:1",
    ],
    ["H.264 with odd sides", silent("libx264", "65x49", "yuv444p"), {}, [64, 48], "1:1"],
    ["a video of one pixel", silent("mpeg4", "1x1"), {}, [2, 2], "1:1"],
    ["a video over the pixel limit", silentMp4, { maxPixels: 1000 }, [36, 26], "1:1"],
    [
        "a copied video with stretched pixels",
        () =>
            madeByFfmpeg("out.mp4", [
                "-filter_complex",
                "testsrc=size=64x48:rate=10:duration=1,format=yuv420p,setsar=2[v]",
                ...["-map", "[v]", "-c:v", "libx264"],
            ]),
        {},
        [128, 48],
        "2:1",
    ],
    [
        "a converted video with stretched pixels",
        () => remade("out.webm", vp9Webm, ["-aspect", "8:3"]),
        {},
        [64, 24],
        "1:1",
    ],
];

for (const [name, sample, options, size, pixelShape, rotation] of sizes) {
    Deno.test(`${name} is measured as displayed`, async () => {
        const video = await processed(await sample(), options);
        const [stream] = video.streams;

        assertEquals([video.width, video.height], size);
        assertEquals(sizeOf(video.still), size);
        assertEquals(
            [stream.codec_name, stream.pix_fmt, stream.sample_aspect_ratio],
            ["h264", "yuv420p", pixelShape],
        );
        assertEquals(
            stream.side_data_list?.find((data) => data.rotation !== undefined)?.rotation,
            rotation,
        );
    });
}

const covers = [
    ["is the still of audio", "64x48", {}, [64, 48]],
    ["is scaled down", "2000x100", {}, [1280, 64]],
    ["too large to read is left out", "64x48", { maxInputPixels: 100 }, undefined],
] as const;

for (const [name, size, options, still] of covers) {
    Deno.test(`cover art ${name}, and isn't kept in the file`, async () => {
        const audio = await processed(await flacWithCover(size), options);

        assertEquals(
            [audio.kind, audio.mediaType, codecs(audio)],
            ["audio", "audio/flac", ["flac"]],
        );
        assertEquals(audio.still && sizeOf(audio.still), still);
        assert(!contains(audio.output, "SECRET"));
    });
}

Deno.test("an MP4 can be played before it has all arrived", async () => {
    const { output } = await processed(await h264Mp4());
    const text = new TextDecoder("latin1").decode(output);

    assert(text.indexOf("moov") < text.indexOf("mdat"));
});

Deno.test("only one audio track is kept", async () => {
    const twoTracks = await madeByFfmpeg("out.mp4", [
        ...["-i", "0", "-map", "0:v", "-map", "0:a", "-map", "0:a", "-c", "copy"],
    ], [await h264Mp4()]);

    assertEquals(codecs(await processed(twoTracks)), ["h264", "aac"]);
});

Deno.test("a video's still isn't its black first frame", async () => {
    const fadesIn = await madeByFfmpeg("out.mp4", [
        "-filter_complex",
        "color=c=black:s=64x48:r=10:d=0.2[a];color=c=red:s=64x48:r=10:d=1[b];[a][b]concat[v]",
        ...["-map", "[v]", "-c:v", "libx264"],
    ]);

    const { still } = await processed(fadesIn);

    assert(still);
    assert(decode(still).data[0] > 200);
});

Deno.test("a recording without a duration gets one", async () => {
    const live = await remade("out.webm", vp9Webm, ["-live", "1"]);
    assertEquals((await probed(live)).format.duration, undefined);

    const { duration } = await processed(live);

    assert(duration !== undefined && duration > 0);
});

Deno.test("a day's gap in a video isn't filled with frames", async () => {
    const gap = await madeByFfmpeg("out.mkv", [
        "-filter_complex",
        "testsrc=size=64x48:rate=10:duration=1,setpts='PTS+gte(N,5)*86400/TB'[v]",
        ...["-map", "[v]", "-fps_mode", "vfr", "-c:v", "mpeg4"],
    ]);

    const { output } = await processed(gap, { convertTimeoutMs: 10_000 });

    assert(output.length < 100_000);
});

Deno.test("a copy which fails is converted instead", async () => {
    const headless = await madeByFfmpeg("out.mka", [
        ...["-filter_complex", "sine=duration=1[a]", "-map", "[a]", "-c:a", "flac"],
    ]);
    // FLAC whose header (CodecPrivate) is made a Void element decodes, but can't be copied.
    const at = new TextDecoder("latin1").decode(headless).indexOf("\x63\xa2");
    headless.set([0xec, headless[at + 2] + 1], at);

    const audio = await processed(headless);

    assertEquals([audio.mediaType, codecs(audio)], ["audio/mp4", ["aac"]]);
});

Deno.test("an MP4 cut off after its index keeps what there is", async () => {
    const whole = await remade("out.mp4", await h264Mp4(), ["-movflags", "+faststart"]);

    const video = await processed(whole.subarray(0, whole.length / 2));

    assert(video.duration !== undefined && video.duration < 1);
});

Deno.test("a file is inspected as it is, with its still", async () => {
    const files = [
        [hevcMov, { kind: "video", width: 32, height: 24 }, [32, 24]],
        [await flacWithCover(), { kind: "audio", width: undefined, height: undefined }, [64, 48]],
    ] as const;

    for (const [bytes, expected, stillSize] of files) {
        const result = await processor().inspect(ReadableStream.from([bytes]));
        assert(result.ok);
        const { still, duration, ...details } = result.details;

        assertEquals(details, expected);
        assert(duration !== undefined && duration > 0);
        assertEquals(sizeOf(still), stillSize);
    }
});

Deno.test("Verso can process video and audio with this ffmpeg", async () => {
    await processor().check();
});
