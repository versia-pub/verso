/**
 * Photos for seeds, which the dev server's control server serves from the folder it was given.
 * @module
 */
import { makePicture, type PictureOptions } from "./picture.ts";

/** Gives the photo `name`, or a picture made from `fallback` if the dev server doesn't have it. */
export type Photos = (name: string, fallback: PictureOptions) => Promise<Blob>;

/** The photos behind the control server at `control`. */
export const createPhotos =
    (control: string, fetchPage: typeof fetch = fetch): Photos => async (name, fallback) => {
        const response = await fetchPage(`${control}/photos/${name}.jpg`);
        if (response.status === 404) {
            await response.body?.cancel();

            return makePicture(fallback);
        }
        if (!response.ok) {
            throw new Error(`The control server answered ${response.status} for ${name}.jpg.`);
        }

        return await response.blob();
    };
