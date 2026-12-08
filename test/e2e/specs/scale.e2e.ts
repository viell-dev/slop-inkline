// Inkline in a vault with many symbols: what each keystroke after the
// trigger costs, as type to insert lists them, by name, reading, or
// translation. Rendering the many symbols of one note is measured in
// render.e2e.ts, and building the index of what they say about themselves, for
// up to 10,000 symbols, in the manual text-index.e2e.ts.

import { browser, expect } from "@wdio/globals";
import { encodePng } from "../../support/png.ts";
import { loadModules, toBase64 } from "../support/browser.ts";
import { openAtMarker } from "../support/editor.ts";

/** How many symbols the vault holds, in folders of a hundred. */
const count = 5000;

/**
 * The most a keystroke's search may take, for the slowest query, each the
 * fastest of three rounds. In Docker on Windows 11, with 5,000 symbols, it
 * was 6 ms in Obsidian 1.14.4 and 8 ms in 1.13.4, and 18 ms at worst over
 * every round. A search that scanned the vault once for each symbol took
 * over a second, which ends the rounds and fails the test on its time.
 */
const budget = 100;

/** A synthetic symbol: the line box, with a grey block in it. */
function symbol(): string {
  const width = 64;
  const height = 192;
  const data = new Uint8Array(width * height * 4);
  for (let y = 48; y < 144; y++) {
    for (let x = 8; x < 56; x++) {
      data.set([126, 126, 126, 255], (y * width + x) * 4);
    }
  }
  return toBase64(encodePng({ width, height, data }));
}

describe("A vault with many symbols", function () {
  // Making 5,000 symbols takes 20 s or more beside the other version's tests,
  // and the hook takes the suite's limit, not one it sets itself.
  this.timeout(600_000);

  before(async function () {
    await loadModules();
    // In batches, each well within WebDriver's limit for one script, and each
    // making only what is missing, so that one sent again does no harm.
    const png = symbol();
    for (let first = 0; first < count; first += 500) {
      await browser.executeObsidian(
        async ({ app }, from, to, image) => {
          const data = Uint8Array.from(atob(image), (c) => c.charCodeAt(0));
          const { writeText } = window.inklineTest.text;
          for (let index = from; index < to; index++) {
            const folder = `Many/${String(Math.floor(index / 100)).padStart(2, "0")}`;
            for (const path of ["Many", folder]) {
              if (app.vault.getFolderByPath(path) === null) {
                await app.vault.createFolder(path);
              }
            }
            const file = `${folder}/glyph ${String(index).padStart(4, "0")}.ink.png`;
            if (app.vault.getFileByPath(file) === null) {
              const id = String(index).padStart(4, "0");
              const read = await writeText(data, "reading", [`TA${id}`]);
              const said = await writeText(read, "translation", [
                `rice field ${id}`,
              ]);
              await app.vault.createBinary(file, said.slice().buffer);
            }
          }
        },
        first,
        Math.min(first + 500, count),
        png,
      );
    }
    await browser.executeObsidian(async ({ app }) => {
      // A note that uses one of them twice, which ranks it first.
      await app.vault.create(
        "Large.md",
        "Used: ![[glyph 0007.ink.png]] ![[glyph 0007.ink.png]]\n\nHERE\n",
      );
    });
    await browser.waitUntil(async () =>
      browser.executeObsidian(
        ({ app }) =>
          (app.metadataCache.resolvedLinks["Large.md"]?.[
            "Many/00/glyph 0007.ink.png"
          ] ?? 0) === 2,
      ),
    );
  });

  describe("as each letter is typed", function () {
    // The suite's 600 s are for making the symbols; a search that hangs
    // fails here sooner.
    this.timeout(120_000);

    it("finds the symbols a keystroke matches within a few frames", async function () {
      await openAtMarker("Large.md", "HERE");
      const result = await browser.executeObsidian(async ({ app }, limit) => {
        // The list Inkline registered, among the editor's suggestions: an
        // internal of Obsidian's that only this measurement reads.
        const manager: unknown = Reflect.get(app.workspace, "editorSuggest");
        const suggests: unknown =
          typeof manager === "object" && manager !== null
            ? Reflect.get(manager, "suggests")
            : undefined;
        const registered: readonly unknown[] = Array.isArray(suggests)
          ? suggests
          : [];
        // By its class's name, which the build keeps, as it does not minify.
        const name = (suggest: unknown): string =>
          typeof suggest === "object" && suggest !== null
            ? suggest.constructor.name
            : typeof suggest;
        const found = registered.find(
          (suggest) => name(suggest) === "SymbolSuggest",
        );
        const search: unknown =
          typeof found === "object" && found !== null
            ? Reflect.get(found, "getSuggestions")
            : undefined;
        const file = app.vault.getFileByPath("Large.md");
        if (typeof search !== "function" || file === null) {
          throw new Error(
            `no list of symbols registered among ${JSON.stringify(registered.map(name))}`,
          );
        }
        /** What the list shows for `query`, in one search. */
        const rowsOf = (query: string): unknown[] => {
          const rows: unknown = search.call(found, {
            query,
            file,
            editor: undefined,
            start: { line: 2, ch: 0 },
            end: { line: 2, ch: query.length + 2 },
          });
          return Array.isArray(rows) ? rows : [];
        };
        /** The offer to draw a new ink under a name no ink has, if a row. */
        const offerOf = (row: unknown): string | undefined =>
          typeof row === "object" &&
          row !== null &&
          Reflect.get(row, "offer") === "new"
            ? String(Reflect.get(row, "name"))
            : undefined;
        /** The inks' paths among `rows`, top first, without the offer. */
        const inksOf = (rows: unknown[]): string[] =>
          rows
            .filter((row) => offerOf(row) === undefined)
            .map((row) =>
              typeof row === "object" && row !== null
                ? String(Reflect.get(row, "path"))
                : "",
            );
        /** The name the list offers to draw a new ink under, if any. */
        const offered = (rows: unknown[]): string | undefined =>
          rows.map(offerOf).find((name) => name !== undefined);
        const list = (query: string): string[] => inksOf(rowsOf(query));
        // Reading the vault's text takes a moment after its files are made.
        const until = Date.now() + 60_000;
        while (list("ta4999").length === 0) {
          if (Date.now() > until) throw new Error("the text was never read");
          await new Promise((resolve) => window.setTimeout(resolve, 100));
        }
        // As each letter of a name is typed, then a name with a space, a
        // number in full, a reading as it is typed and a translation, which
        // every symbol holds, and nothing that matches.
        const queries = [
          "",
          "g",
          "gl",
          "gly",
          "glyph",
          "glyph 4",
          "glyph 42",
          "glyph 4242",
          "4242",
          "t",
          "ta",
          "ta42",
          "ta4242",
          "rice field 4242",
          "zzzz",
        ];
        // Each query's fastest of three rounds: a slow search is slow in every
        // round, while other work beside the test, such as the other Obsidian
        // version's tests, slows only some. The search remembers nothing from
        // one round to the next, so each round does all of its work.
        // A search far over budget ends the rounds, so that the test reports
        // its times rather than running out of time.
        // Each time covers the whole list, the offer to draw a new ink too.
        const best = new Map<string, number>();
        const lists = new Map<string, string[]>();
        const offers = new Map<string, string | undefined>();
        rounds: for (let round = 0; round < 3; round++) {
          for (const query of queries) {
            const started = performance.now();
            const rows = rowsOf(query);
            const ms = performance.now() - started;
            lists.set(query, inksOf(rows));
            offers.set(query, offered(rows));
            best.set(query, Math.min(best.get(query) ?? ms, ms));
            if (ms > limit * 10) break rounds;
          }
        }
        const times = [...best.values()];
        return {
          symbols: app.vault
            .getFiles()
            .filter(
              (entry) =>
                entry.path.startsWith("Many/") &&
                entry.path.endsWith(".ink.png"),
            ).length,
          times,
          all: lists.get("") ?? [],
          spaced: lists.get("glyph 4242") ?? [],
          number: lists.get("4242") ?? [],
          reading: lists.get("ta4242") ?? [],
          translation: lists.get("rice field 4242") ?? [],
          none: lists.get("zzzz") ?? [],
          // A name no ink has is offered, after the inks a reading finds,
          // and alone where nothing matches; one an ink has, or with a
          // space, is not.
          offered: [
            offers.get("ta4242") ?? null,
            offers.get("zzzz") ?? null,
            offers.get("glyph 4242") ?? null,
            offers.get("glyph") ?? null,
            offers.get("") ?? null,
          ],
        };
      }, budget);
      console.log(
        `${String(result.symbols)} symbols, each query's fastest of three rounds: ${result.times.map((ms) => ms.toFixed(1)).join(", ")} ms`,
      );
      expect(result.symbols).toBe(count);
      // The time first: a search far over budget ends the rounds, before
      // the later queries have their lists.
      expect(Math.max(...result.times)).toBeLessThan(budget);
      // The list holds the 50 best, the one the note uses most first.
      expect(result.all).toHaveLength(50);
      expect(result.all[0]).toBe("Many/00/glyph 0007.ink.png");
      expect(result.spaced).toEqual(["Many/42/glyph 4242.ink.png"]);
      expect(result.number[0]).toBe("Many/42/glyph 4242.ink.png");
      expect(result.reading).toEqual(["Many/42/glyph 4242.ink.png"]);
      expect(result.translation).toEqual(["Many/42/glyph 4242.ink.png"]);
      expect(result.none).toEqual([]);
      expect(result.offered).toEqual(["ta4242", "zzzz", null, "glyph", null]);
    });
  });
});
