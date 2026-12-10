/** A fixture for the test of `importRunes`: a class with a `$state` and a `$derived`. */
import { double } from "./fixture-double.ts";
import { Label, type Shape } from "./fixture-label.svelte.ts";

export class Counter {
    count = $state(1);
    readonly doubled = $derived(double(this.count));
    readonly #next = $derived(this.count + 1);
    readonly label: Shape = new Label();

    get next(): number {
        return this.#next;
    }
}
