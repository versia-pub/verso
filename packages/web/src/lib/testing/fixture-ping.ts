/** A fixture for the test of `importRunes`: a plain module in an import cycle with `fixture-pong.ts`. */
import { pong } from "./fixture-pong.ts";

export const where = import.meta.url;

export const ping = (): string => "ping";

export const both = (): string => ping() + pong();
