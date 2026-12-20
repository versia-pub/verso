import { assertEquals } from "@std/assert";
import { syncNotice } from "./sync-notice.ts";

Deno.test("a problem saving is told, and saving as usual is not", () => {
    assertEquals(
        syncNotice("error"),
        "Couldn't save your settings. Your changes are kept on this device.",
    );
    assertEquals(
        syncNotice("offline"),
        "You're offline. Your settings will be saved when you're back.",
    );
    assertEquals(syncNotice("saving"), undefined);
    assertEquals(syncNotice("saved"), undefined);
});
