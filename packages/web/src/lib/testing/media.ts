/**
 * A `matchMedia` that matches nothing, for a test of a module that reaches a `MediaQuery`.
 * @module
 */
class Unmatched extends EventTarget {
    matches = false;
}

Object.assign(globalThis, { window: globalThis, matchMedia: () => new Unmatched() });
