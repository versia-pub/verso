/**
 * The outside web page the dev server's instances can fetch, so a post linking it gets a card.
 * @module
 */

const host = "garden.example";

const chillies = (withImage: boolean): string =>
    `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta property="og:title" content="Overwintering chilli plants">
<meta property="og:description" content="How to keep them alive indoors until spring, without a heated greenhouse.">
<meta property="og:site_name" content="${host}">
${withImage ? `<meta property="og:image" content="https://${host}/petals.jpg">` : ""}
</html>`;

const answer = async (path: string, photos: string | undefined): Promise<Response> => {
    if (path === "/chillies") {
        return new Response(chillies(photos !== undefined), {
            headers: { "content-type": "text/html; charset=utf-8" },
        });
    }
    if (path !== "/petals.jpg" || photos === undefined) return new Response(null, { status: 404 });

    try {
        return new Response(await Deno.readFile(`${photos}/petals.jpg`), {
            headers: { "content-type": "image/jpeg" },
        });
    } catch (error) {
        if (!(error instanceof Deno.errors.NotFound)) throw error;

        return new Response(null, { status: 404 });
    }
};

/**
 * `network` with `https://garden.example/chillies` on it, which has a picture if `photos` is the
 * folder holding `petals.jpg`.
 */
export const withPages =
    (network: typeof fetch, photos?: string): typeof fetch => async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.hostname !== host) return await network(request);

        return await answer(url.pathname, photos);
    };
