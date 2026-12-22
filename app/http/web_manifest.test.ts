import { assertEquals } from "@std/assert";
import { webManifest } from "./web_manifest.ts";

Deno.test("the manifest names the app after the instance, with its description and icons", () => {
    const manifest = webManifest(
        { name: "Tea Room", description: "Talk about tea" },
        "tea.example",
    );

    assertEquals(manifest, {
        id: "/",
        start_url: "/",
        scope: "/",
        name: "Tea Room",
        short_name: "Tea Room",
        description: "Talk about tea",
        display: "standalone",
        background_color: "#120a17",
        theme_color: "#120a17",
        icons: [
            { src: "/_web/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
            {
                src: "/_web/icons/icon-192.png",
                sizes: "192x192",
                type: "image/png",
                purpose: "any",
            },
            {
                src: "/_web/icons/icon-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "any",
            },
            {
                src: "/_web/icons/maskable-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "maskable",
            },
        ],
    });
});

Deno.test("an instance without a name or description is named by its domain, with none", () => {
    const manifest = webManifest({ description: "" }, "tea.example");

    assertEquals(manifest.name, "tea.example");
    assertEquals(manifest.short_name, "tea.example");
    assertEquals("description" in manifest, false);
});

Deno.test("a name with quotes, markup, emoji and newlines survives as JSON", () => {
    const name = 'The "<Tea>" 🫖\nRoom';

    const manifest = JSON.parse(
        JSON.stringify(webManifest({ name, description: "" }, "a.example")),
    );

    assertEquals(manifest.name, name);
});
