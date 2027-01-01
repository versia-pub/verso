import { assertEquals } from "@std/assert";
import { brandIcon, brandPicture } from "./brand.ts";

Deno.test("the brand icon is the widest one, or none when there are none", () => {
    const icons = [
        { src: "https://a.example/36.png", size: "36x36" },
        { src: "https://a.example/192.png", size: "192x192" },
        { src: "https://a.example/72.png", size: "72x72" },
    ];

    assertEquals(brandIcon(icons), "https://a.example/192.png");
    assertEquals(brandIcon([]), undefined);
});

Deno.test("of two icons of the same size the first is the brand icon", () => {
    const icons = [
        { src: "https://a.example/first.png", size: "64x64" },
        { src: "https://a.example/second.png", size: "64x64" },
    ];

    assertEquals(brandIcon(icons), "https://a.example/first.png");
});

Deno.test("an icon of any size is passed over for one with a size", () => {
    const sized = { src: "https://a.example/64.png", size: "64x64" };
    const small = { src: "https://a.example/8.png", size: "8x8" };
    const any = { src: "https://a.example/any.svg", size: "any" };

    assertEquals(brandIcon([any, sized]), sized.src);
    assertEquals(brandIcon([sized, any]), sized.src);
    assertEquals(brandIcon([any, small]), small.src);
    assertEquals(brandIcon([small, any]), small.src);
});

Deno.test("the instance's picture is the one someone chose, not the generated pattern", () => {
    const at = (url: string) => brandPicture({ thumbnail: { url, description: "" } });

    assertEquals(at("https://a.example/instance/thumbnail.png"), undefined);
    assertEquals(
        at("https://a.example/media/thumbnail.png"),
        "https://a.example/media/thumbnail.png",
    );
});
