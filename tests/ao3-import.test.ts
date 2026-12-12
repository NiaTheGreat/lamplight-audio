import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const cacheDir = mkdtempSync(path.join(tmpdir(), "abg-ao3-"));
process.env.CACHE_DIR = cacheDir;
delete process.env.BLOB_READ_WRITE_TOKEN;
afterAll(() => rmSync(cacheDir, { recursive: true, force: true }));

import { resetAo3Cooldown } from "@/lib/ao3/fetch";
import { importAo3 } from "@/lib/ao3/import";
import { getObject } from "@/lib/storage/storage";
import { IN_PROGRESS, TWO_CHAPTERS } from "./fixtures/ao3-work";

const base = { skipNotes: true, browseOnly: true, allowWip: false };
let calls = 0;
const page = (html: string) =>
  (async (url: string) => {
    calls++;
    return Object.defineProperty(new Response(html), "url", { value: url });
  }) as unknown as typeof fetch;

beforeEach(() => {
  calls = 0;
  resetAo3Cooldown();
});

describe("importAo3", () => {
  it("adds a linked work to Browse without putting it on the Shelf, then knows it", async () => {
    const r = await importAo3(
      { ...base, link: "archiveofourown.org/works/4001737/chapters/5" },
      page(TWO_CHAPTERS),
    );
    expect(r.status).toBe("added");
    if (r.status !== "added") return;
    expect(r.book.chapters).toHaveLength(2);
    expect(await getObject(`books/${r.book.id}.json`)).not.toBeNull();
    expect(await getObject(`library/${r.book.id}.json`)).toBeNull();

    // The same work again: found by its AO3 number, AO3 isn't asked.
    calls = 0;
    const again = await importAo3(
      { ...base, link: "https://archiveofourown.org/works/4001737" },
      page(TWO_CHAPTERS),
    );
    expect(again).toMatchObject({ status: "exists", id: r.book.id });
    expect(calls).toBe(0);
  });

  it("puts it on the Shelf when not browse-only", async () => {
    const r = await importAo3({
      ...base,
      browseOnly: false,
      html: TWO_CHAPTERS.replace(/4001737/g, "999"),
    });
    // a saved page, no fetch at all
    expect(r.status).toBe("added");
    if (r.status === "added") expect(await getObject(`library/${r.book.id}.json`)).not.toBeNull();
  });

  it("asks before adding a work that isn't finished", async () => {
    const wip = IN_PROGRESS.replace(/4001737/g, "555");
    const first = await importAo3({ ...base, link: "archiveofourown.org/works/555" }, page(wip));
    expect(first).toMatchObject({ status: "wip", chaptersPosted: 2, chaptersTotal: 5 });
    resetAo3Cooldown();
    const second = await importAo3(
      { ...base, allowWip: true, link: "archiveofourown.org/works/555" },
      page(wip),
    );
    expect(second.status).toBe("added");
  });

  it("rejects a link that isn't an AO3 work without fetching", async () => {
    await expect(
      importAo3({ ...base, link: "https://example.com/works/1" }, page("")),
    ).rejects.toThrow(/doesn't look like a link/);
    expect(calls).toBe(0);
  });

  it("adds a page copied from the reader's browser without asking AO3", async () => {
    const r = await importAo3({
      ...base,
      html: TWO_CHAPTERS.replace(/4001737/g, "4242"),
    });
    expect(r.status).toBe("added");
    expect(calls).toBe(0);
  });
});
