/**
 * Pictures made in code, for seeding, that work in browsers and in Deno.
 * @module
 */
import { encode } from "fast-png";

/** A colour as red, green and blue, each 0 to 255. */
export type Colour = readonly [number, number, number];

/** What a picture looks like. */
export type PictureOptions = {
    readonly width: number;
    readonly height: number;
    /** The colour at the top left. */
    readonly from: Colour;
    /** The colour at the bottom right. */
    readonly to: Colour;
};

/** A PNG that fades diagonally from one colour to another, so a crop of it is recognisable. */
export const makePicture = ({ width, height, from, to }: PictureOptions): Blob => {
    const data = new Uint8Array(width * height * 3);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const t = (x / Math.max(width - 1, 1) + y / Math.max(height - 1, 1)) / 2;
            const at = (y * width + x) * 3;

            for (let channel = 0; channel < 3; channel++) {
                data[at + channel] = Math.round(from[channel] + (to[channel] - from[channel]) * t);
            }
        }
    }

    const png = encode({ width, height, data, depth: 8, channels: 3 });

    return new Blob([png.slice()], { type: "image/png" });
};
