/** What the list dialog opens for: a new list, or the list `id`. */
export type ListTarget = {
    readonly id?: string;
    /** Puts focus in the search for people. */
    readonly addPeople?: boolean;
};
