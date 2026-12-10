/** A fixture for the test of `importRunes`: a module that a rune module imports. */
export type Shape = { text: string };

export class Label implements Shape {
    text = $state("");
}
