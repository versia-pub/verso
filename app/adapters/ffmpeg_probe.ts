/**
 * Reads what ffprobe prints.
 * @module
 */
import { z } from "zod";

/** A file's first video stream, other than an attached picture, sized as displayed. */
export type VideoStream = {
    readonly index: number;
    readonly codec?: string;
    readonly pixelFormat?: string;
    readonly width: number;
    readonly height: number;
    readonly square: boolean;
    readonly rotated: boolean;
};

/** A file's first audio stream. */
type AudioStream = {
    readonly index: number;
    readonly codec?: string;
    readonly channels?: number;
};

/** What ffprobe says of a file that has video or audio. */
export type Source = {
    readonly formatName: string;
    readonly duration?: number;
    readonly video?: VideoStream;
    readonly audio?: AudioStream;
    /** The index of the attached picture's stream. */
    readonly cover?: number;
};

const probeSchema = z.object({
    format: z.object({
        format_name: z.string(),
        duration: z.string().optional(),
    }),
    streams: z.array(z.object({
        index: z.number(),
        codec_type: z.string().optional(),
        codec_name: z.string().optional(),
        pix_fmt: z.string().optional(),
        width: z.number().optional(),
        height: z.number().optional(),
        sample_aspect_ratio: z.string().optional(),
        channels: z.number().optional(),
        disposition: z.object({ attached_pic: z.number() }).optional(),
        side_data_list: z.array(z.object({ rotation: z.number().optional() })).optional(),
    })),
});

type ProbedStream = z.infer<typeof probeSchema>["streams"][number];

const videoStream = (stream: ProbedStream): VideoStream => {
    const [numerator, denominator] = (stream.sample_aspect_ratio ?? "").split(":").map(Number);
    // Unknown ratios are printed as 0:1, or not at all.
    const ratio = numerator > 0 && denominator > 0 ? numerator / denominator : 1;
    const rotation = stream.side_data_list?.find((data) => data.rotation !== undefined)
        ?.rotation ?? 0;
    const coded = stream.width ?? 0;
    const width = coded && Math.max(1, Math.round(coded * ratio));
    const height = stream.height ?? 0;
    const sideways = Math.abs(rotation % 180) === 90;

    return {
        index: stream.index,
        codec: stream.codec_name,
        pixelFormat: stream.pix_fmt,
        width: sideways ? height : width,
        height: sideways ? width : height,
        square: ratio === 1,
        rotated: rotation % 360 !== 0,
    };
};

/** What ffprobe's JSON says of a file, or `undefined` if it has no video or audio. */
export const sourceOf = (json: string): Source | undefined => {
    const { format, streams } = probeSchema.parse(JSON.parse(json));
    const isPicture = (stream: ProbedStream) => stream.disposition?.attached_pic === 1;
    const video = streams.find((stream) => stream.codec_type === "video" && !isPicture(stream));
    const audio = streams.find((stream) => stream.codec_type === "audio");
    if (!video && !audio) return undefined;

    const duration = Number(format.duration);

    return {
        formatName: format.format_name,
        duration: duration > 0 ? duration : undefined,
        video: video && videoStream(video),
        audio: audio &&
            { index: audio.index, codec: audio.codec_name, channels: audio.channels },
        cover: streams.find(isPicture)?.index,
    };
};
