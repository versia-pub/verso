import { assertEquals, assertRejects } from "@std/assert";
import { ApiError, type List } from "../../api/mod.ts";
import { importRunes } from "../../testing/runes.ts";
import { answeringMembers, openLists, person, settle } from "./testing.ts";

const { ListsState } = await importRunes<typeof import("./lists-state.svelte.ts")>(
    import.meta.resolve("./lists-state.svelte.ts"),
);

const listOf = (id: string, title: string): List => ({
    id,
    title,
    replies_policy: "list",
    exclusive: false,
});

/** The store is for members, which no test of this one asks for. */
const store = {} as ConstructorParameters<typeof ListsState>[1];

/** Lists whose loads take their answers from `answers`, where an error is a failed request. */
const answeringFrom = (answers: (readonly List[] | Error)[]) =>
    new ListsState(
        {
            lists: {
                list: () => {
                    const answer = answers.shift() ?? [];

                    return answer instanceof Error
                        ? Promise.reject(answer)
                        : Promise.resolve([...answer]);
                },
            },
        } as unknown as ConstructorParameters<typeof ListsState>[0],
        store,
    );

const answering = (...answers: (readonly List[] | Error)[]) => answeringFrom(answers);

const titles = (lists: readonly List[]): string[] => lists.map(({ title }) => title);

Deno.test("holds nothing until it is loaded, then the lists in the server's order", async () => {
    const state = answering([listOf("1", "Zebra"), listOf("2", "Ant")]);
    assertEquals([state.task.status, state.lists.length], ["idle", 0]);

    await state.task.run();

    assertEquals(titles(state.lists), ["Zebra", "Ant"]);
});

Deno.test("keeps the shown lists while it loads again, and takes the new ones", async () => {
    const state = answering([listOf("1", "Old")], [listOf("1", "Renamed")]);
    await state.task.run();

    const again = state.task.run();

    assertEquals([state.task.status, ...titles(state.lists)], ["ready", "Old"]);
    await again;
    assertEquals(titles(state.lists), ["Renamed"]);
});

Deno.test("keeps the lists when loading again fails, and says it failed", async () => {
    const state = answering([listOf("1", "Kept")], new Error("offline"));
    await state.task.run();

    await state.task.run();

    assertEquals([state.task.status, ...titles(state.lists)], ["failed", "Kept"]);
});

Deno.test("finds a list by its id, and none for an id it doesn't have", async () => {
    const state = answering([listOf("1", "Kitchen"), listOf("2", "Kitchen")]);
    await state.task.run();

    assertEquals(state.find("2")?.id, "2");
    assertEquals(state.find("3"), undefined);
});

Deno.test("counts as loaded once a load has answered, even with no lists", async () => {
    const state = answering(new Error("offline"), []);

    await state.task.run();
    assertEquals(state.loaded, false);

    await state.task.run();
    assertEquals(state.loaded, true);
});

/** What looking for the list "2" finds, and how many answers it leaves unasked. */
const lookingFor = async (...answers: (readonly List[] | Error)[]) => {
    const state = answeringFrom(answers);

    await state.lookFor("2");

    return [state.find("2")?.title, state.task.status, answers.length];
};

const old = [listOf("1", "Old")];
const made = [...old, listOf("2", "New")];

Deno.test("looks once for a list that the first answer has", async () => {
    assertEquals(await lookingFor(made, made), ["New", "ready", 1]);
});

Deno.test("looks again for a list the first answer lacks, as it may be from before", async () => {
    assertEquals(await lookingFor(old, made), ["New", "ready", 0]);
});

Deno.test("gives up on a list after the second answer", async () => {
    assertEquals(await lookingFor(old, old, made), [undefined, "ready", 1]);
});

Deno.test("says a look failed, without asking again after a first failure", async () => {
    assertEquals(await lookingFor(new Error("offline"), made), [undefined, "failed", 1]);
    assertEquals(await lookingFor(old, new Error("offline")), [undefined, "failed", 0]);
});

Deno.test("refreshes the lists and the shown members, leaving out a list that has gone", async () => {
    const { lists, asked } = answeringMembers([person("1")]);

    const problem = await lists.refresh(["7", "deleted"]);

    assertEquals(problem, undefined);
    assertEquals(asked, [["7", { limit: 41 }]]);
});

Deno.test("says when a refresh couldn't get the lists", async () => {
    const state = answering(new Error("offline"));

    assertEquals(await state.refresh([]), "Couldn't load your lists");
});

Deno.test("says when a refresh couldn't get a list's members", async () => {
    const { lists } = answeringMembers(new Error("offline"));

    assertEquals(await lists.refresh(["7"]), "Couldn't load members");
});

/** Lists loaded with "1", titled "Old", and its requests left open. */
const loadedLists = async () => {
    const held = openLists();
    const loading = held.lists.task.run();
    held.open("lists")[0].done.resolve([listOf("1", "Old")]);
    await loading;

    return held;
};

Deno.test("a list made before the lists were loaded doesn't pass for all of them", async () => {
    const { lists, open } = openLists();

    const made = lists.create({ title: "New" });
    open("create")[0].done.resolve(listOf("2", "New"));

    assertEquals((await made).id, "2");
    assertEquals([lists.loaded, lists.lists.length], [false, 0]);
});

Deno.test("a load asked before a create doesn't undo it", async () => {
    const { lists, open } = await loadedLists();
    const loading = lists.task.run();

    const made = lists.create({ title: "New" });
    open("create")[0].done.resolve(listOf("2", "New"));
    await made;
    open("lists")[1].done.resolve([listOf("1", "Old")]);
    await settle();

    assertEquals(titles(lists.lists), ["Old", "New"]);
    open("lists")[2].done.resolve([listOf("1", "Old"), listOf("2", "New")]);
    await loading;
    assertEquals(titles(lists.lists), ["Old", "New"]);
});

Deno.test("a load asked during an update waits for it, then asks", async () => {
    const { lists, open } = await loadedLists();

    const updated = lists.update("1", { title: "Renamed" });
    const loading = lists.task.run();
    await settle();

    assertEquals([open("lists").length, ...titles(lists.lists)], [1, "Renamed"]);
    open("update")[0].done.resolve(listOf("1", "Renamed"));
    await updated;
    await settle();
    open("lists")[1].done.resolve([listOf("1", "Renamed")]);
    await loading;
    assertEquals(titles(lists.lists), ["Renamed"]);
});

Deno.test("a load asked before a remove doesn't bring the list back", async () => {
    const { lists, open } = await loadedLists();
    const loading = lists.task.run();

    const removed = lists.remove("1");
    await settle();
    open("delete")[0].done.resolve(undefined);
    await removed;
    open("lists")[1].done.resolve([listOf("1", "Old")]);
    await settle();

    assertEquals(titles(lists.lists), []);
    open("lists")[2].done.resolve([]);
    await loading;
});

Deno.test("removing a list the server no longer has drops it", async () => {
    const { lists, open } = await loadedLists();
    const members = lists.members("1");

    const removed = lists.remove("1");
    await settle();
    open("delete")[0].done.reject(new ApiError(404, "Record not found", undefined, undefined));
    await removed;

    assertEquals(lists.lists, []);
    assertEquals(lists.members("1") === members, false);
});

Deno.test("a failed update puts back its own field, and leaves a newer one alone", async () => {
    const { lists, open } = await loadedLists();

    const renamed = lists.update("1", { title: "Renamed" });
    const hidden = lists.update("1", { exclusive: true });
    assertEquals([lists.find("1")?.title, lists.find("1")?.exclusive], ["Renamed", true]);
    await settle();
    open("update")[0].done.reject(new Error("refused"));

    await assertRejects(() => renamed, Error, "refused");
    assertEquals([lists.find("1")?.title, lists.find("1")?.exclusive], ["Old", true]);

    await settle();
    open("update")[1].done.resolve({ ...listOf("1", "Old"), exclusive: true });
    await hidden;
    assertEquals([lists.find("1")?.title, lists.find("1")?.exclusive], ["Old", true]);
});

Deno.test("quick updates of one field are sent in turn and end on the last", async () => {
    const { lists, open } = await loadedLists();

    const on = lists.update("1", { exclusive: true });
    const off = lists.update("1", { exclusive: false });
    await settle();

    assertEquals(open("update").length, 1);
    open("update")[0].done.resolve({ ...listOf("1", "Old"), exclusive: true });
    await on;
    assertEquals(lists.find("1")?.exclusive, false);

    await settle();
    open("update")[1].done.resolve(listOf("1", "Old"));
    await off;
    assertEquals(lists.find("1")?.exclusive, false);
});

Deno.test("a refused update puts back what the server last confirmed", async () => {
    const { lists, open } = await loadedLists();

    const first = lists.update("1", { title: "First" });
    const second = lists.update("1", { title: "Second" });
    await settle();
    open("update")[0].done.resolve(listOf("1", "First"));
    await first;
    await settle();
    open("update")[1].done.reject(new Error("refused"));

    await assertRejects(() => second, Error, "refused");
    assertEquals(titles(lists.lists), ["First"]);
});
