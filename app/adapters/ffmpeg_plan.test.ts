import { assertEquals } from "@std/assert";
import { attemptsFor, planFor } from "./ffmpeg_plan.ts";
import type { Source, VideoStream } from "./ffmpeg_probe.ts";

const video = (codec: string, changes: Partial<VideoStream> = {}): VideoStream => ({
    index: 0,
    codec,
    pixelFormat: "yuv420p",
    width: 64,
    height: 48,
    square: true,
    rotated: false,
    ...changes,
});

const source = (
    picture: VideoStream | undefined,
    audio?: string,
    formatName = "matroska,webm",
): Source => ({
    formatName,
    video: picture,
    audio: audio === undefined ? undefined : { index: 1, codec: audio },
});

/** The plan's media type, then what happens to the video and to the audio. */
const planned = (from: Source) => {
    const plan = planFor(from, 64 * 48);
    return [plan.mediaType, plan.video, plan.audio];
};

const videos: [string, Source, string, string, string | undefined][] = [
    ["H.264 and AAC", source(video("h264"), "aac"), "video/mp4", "copy", "copy"],
    [
        "full-range H.264",
        source(video("h264", { pixelFormat: "yuvj420p" })),
        "video/mp4",
        "copy",
        undefined,
    ],
    ["H.264 and Opus", source(video("h264"), "opus"), "video/mp4", "copy", "convert"],
    [
        "rotated H.264",
        source(video("h264", { rotated: true, square: false })),
        "video/mp4",
        "copy",
        undefined,
    ],
    [
        "4:4:4 H.264",
        source(video("h264", { pixelFormat: "yuv444p" }), "aac"),
        "video/mp4",
        "convert",
        "copy",
    ],
    [
        "10-bit H.264",
        source(video("h264", { pixelFormat: "yuv420p10le" })),
        "video/mp4",
        "convert",
        undefined,
    ],
    ["H.264 in MPEG-TS", source(video("h264"), "aac", "mpegts"), "video/mp4", "convert", "copy"],
    ["H.264 in AVI", source(video("h264"), "aac", "avi"), "video/mp4", "convert", "copy"],
    ["large H.264", source(video("h264", { width: 65 })), "video/mp4", "convert", undefined],
    ["VP9 and Opus", source(video("vp9"), "opus"), "video/webm", "copy", "copy"],
    [
        "silent 10-bit VP9",
        source(video("vp9", { pixelFormat: "yuv420p10le" })),
        "video/webm",
        "copy",
        undefined,
    ],
    ["AV1 and Vorbis", source(video("av1"), "vorbis"), "video/mp4", "copy", "convert"],
    ["AV1 and AAC", source(video("av1"), "aac"), "video/mp4", "copy", "copy"],
    ["VP9 and MP3", source(video("vp9"), "mp3"), "video/mp4", "copy", "convert"],
    [
        "4:4:4 VP9",
        source(video("vp9", { pixelFormat: "yuv444p" })),
        "video/mp4",
        "convert",
        undefined,
    ],
    ["rotated VP9", source(video("vp9", { rotated: true })), "video/mp4", "convert", undefined],
    ["stretched AV1", source(video("av1", { square: false })), "video/mp4", "convert", undefined],
    ["large AV1", source(video("av1", { height: 49 })), "video/mp4", "convert", undefined],
    ["VP8 and Opus", source(video("vp8"), "opus"), "video/webm", "copy", "copy"],
    ["silent VP8", source(video("vp8")), "video/webm", "copy", undefined],
    ["VP8 and AAC", source(video("vp8"), "aac"), "video/mp4", "convert", "copy"],
    ["HEVC", source(video("hevc"), "aac"), "video/mp4", "convert", "copy"],
    ["MPEG-4", source(video("mpeg4"), "mp3"), "video/mp4", "convert", "convert"],
];

Deno.test("a video's streams are copied where browsers play them, and converted otherwise", () => {
    for (const [name, from, mediaType, picture, audio] of videos) {
        assertEquals(planned(from), [mediaType, picture, audio], name);
    }
});

const sounds: [string, string, string, string][] = [
    ["mp3", "mp3", "audio/mpeg", "copy"],
    ["aac", "aac", "audio/mp4", "copy"],
    ["opus", "matroska,webm", "audio/webm", "copy"],
    ["vorbis", "matroska,webm", "audio/ogg", "copy"],
    ["opus", "ogg", "audio/ogg", "copy"],
    ["vorbis", "avi", "audio/ogg", "copy"],
    ["flac", "ogg", "audio/flac", "copy"],
    ...["pcm_u8", "pcm_s16le", "pcm_s24le", "pcm_s32le", "pcm_f32le"].map(
        (codec): [string, string, string, string] => [codec, "wav", "audio/wav", "copy"],
    ),
    ["pcm_s16le", "aiff", "audio/mp4", "convert"],
    ["pcm_s16be", "wav", "audio/mp4", "convert"],
    ["pcm_f64le", "wav", "audio/mp4", "convert"],
    ["alac", "mov,mp4,m4a,3gp,3g2,mj2", "audio/mp4", "convert"],
];

Deno.test("an audio file stays as it is where browsers play it, and becomes AAC otherwise", () => {
    for (const [codec, formatName, mediaType, audio] of sounds) {
        assertEquals(
            planned(source(undefined, codec, formatName)),
            [mediaType, undefined, audio],
            `${codec} in ${formatName}`,
        );
    }
});

Deno.test("a plan that copies anything has a conversion to fall back on", () => {
    const attempts = (from: Source) =>
        attemptsFor(from, 8_000_000).map((plan) => [plan.mediaType, plan.video, plan.audio]);

    assertEquals(attempts(source(video("vp9"), "opus")), [
        ["video/webm", "copy", "copy"],
        ["video/mp4", "convert", "convert"],
    ]);
    assertEquals(attempts(source(video("hevc"), "aac")), [
        ["video/mp4", "convert", "copy"],
        ["video/mp4", "convert", "convert"],
    ]);
    assertEquals(attempts(source(undefined, "mp3")), [
        ["audio/mpeg", undefined, "copy"],
        ["audio/mp4", undefined, "convert"],
    ]);
    assertEquals(attempts(source(video("hevc"))), [["video/mp4", "convert", undefined]]);
});
