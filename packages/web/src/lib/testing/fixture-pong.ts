/** A fixture for the test of `importRunes`: a plain module in an import cycle with `fixture-ping.ts`. */
import { ping } from "./fixture-ping.ts";

export const pong = (): string => "pong";

export const echo = (): string => ping();
