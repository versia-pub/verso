/**
 * What the debug menu shows of a seeding run: what runs, how far it is, and what failed.
 * @module
 */
import { messageOf } from "../errors.ts";
import { runEverything, type Seed, type SeedGroup, type Stage } from "./seeds.ts";

/** A seed that failed, as the menu lists it. */
export type FailureLine = {
    readonly id: string;
    readonly label: string;
    readonly message: string;
};

type Progress = { readonly label: string; readonly done: number; readonly total: number };

/** One run of seeds at a time. A run keeps the stage it started with, whoever signs in after. */
export class Seeding {
    #progress = $state.raw<Progress>();
    #finished = $state("");
    #failures = $state.raw<readonly FailureLine[]>([]);

    /** Whether a run is going. */
    get running(): boolean {
        return this.#progress !== undefined;
    }

    /** What the status line says: what runs, or what just ran. */
    get status(): string {
        const progress = this.#progress;
        if (progress === undefined) return this.#finished;

        const count = progress.total > 1 ? ` (${progress.done} of ${progress.total})` : "";

        return `Seeding ${progress.label}${count}…`;
    }

    /** The failures of the last run. */
    get failures(): readonly FailureLine[] {
        return this.#failures;
    }

    /** Runs the seeds of `groups`. Does nothing while a run is going. */
    run = async (groups: readonly SeedGroup[], stage: Stage): Promise<void> => {
        if (this.running) return;

        // Two groups can each have a seed of the same name.
        const names = new Map(
            groups.flatMap(({ label, seeds }) =>
                seeds.map((seed): [string, string] => [seed.id, `${label}: ${seed.label}`])
            ),
        );
        const nameOf = (seed: Seed): string => names.get(seed.id) ?? seed.label;
        const [only] = names.values();
        const what = names.size === 1 ? only : "everything";

        let done = 0;
        this.#failures = [];
        this.#progress = { label: what, done, total: names.size };

        const failures = await runEverything(stage, (seed) => {
            this.#progress = { label: nameOf(seed), done: ++done, total: names.size };
        }, groups);

        this.#progress = undefined;
        this.#failures = failures.map(({ seed, error }) => ({
            id: seed.id,
            label: nameOf(seed),
            message: messageOf(error),
        }));
        this.#finished = failures.length === 0
            ? `Seeded ${what}.`
            : `Seeded ${what}, ${failures.length} failed.`;
    };
}
