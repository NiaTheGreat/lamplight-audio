import { beforeEach, describe, expect, it } from "vitest";
import { parseEpub } from "@/lib/epub";
import { buildWorkEpub } from "@/lib/ao3/epub";
import { fetchWorkPage, resetAo3Cooldown } from "@/lib/ao3/fetch";
import { Ao3PageError, parseWorkPage } from "@/lib/ao3/page";
import { AO3_BOOKMARKLET } from "@/lib/ao3/bookmarklet";
import { parseAo3Url } from "@/lib/ao3/url";
import {
  CHALLENGE_PAGE,
  IN_PROGRESS,
  LOGIN_PAGE,
  ONE_SHOT,
  ONLY_ONE_OF_TWO,
  TWO_CHAPTERS,
} from "./fixtures/ao3-work";

describe("parseAo3Url", () => {
  it.each([
    ["https://archiveofourown.org/works/4001737", "4001737"],
    ["archiveofourown.org/works/4001737/chapters/9?view_adult=true#workskin", "4001737"],
    ["http://www.archiveofourown.com/works/12", "12"],
    ["https://ao3.org/works/5", "5"],
    ["  https://archiveofourown.org/works/4001737  ", "4001737"],
  ])("reads %s", (input, id) => expect(parseAo3Url(input)).toBe(id));

  it.each([
    "https://archiveofourown.org/series/12",
    "https://archiveofourown.org/users/x/works",
    "https://example.com/works/12",
    "https://archiveofourown.org.evil.test/works/12",
    "https://evil.test/?u=archiveofourown.org/works/12",
    "javascript:alert(1)",
    "two words",
    "",
  ])("refuses %s", (input) => expect(parseAo3Url(input)).toBeNull());
});

describe("parseWorkPage", () => {
  it("reads a multi-chapter work", () => {
    const w = parseWorkPage(TWO_CHAPTERS);
    expect(w).toMatchObject({
      workId: "4001737",
      title: "The Long Way",
      author: "quill",
      rating: "Mature",
      fandoms: ["Harbor Lights (TV)"],
      characters: ["Imogen Vale", "Tomas Reyes"],
      words: 1234,
      chaptersPosted: 2,
      chaptersTotal: 2,
      complete: true,
      published: "2020-01-05",
      updated: "2021-03-02",
    });
    expect(w.summaryHtml).toContain("A made-up summary.");
    expect(w.chapters.map((c) => c.title)).toEqual(["Chapter 1: Arrival", "Chapter 2: Harbor"]);
    expect(w.chapters[0].notesHtml).toContain("CHAPTER NOTE 1");
    expect(w.chapters[0].endNotesHtml).toContain("CHAPTER END NOTE 1");
    expect(w.chapters[0].bodyHtml).not.toContain("Chapter Text");
  });

  it("reads a one-shot as one chapter", () => {
    const w = parseWorkPage(ONE_SHOT);
    expect(w.chapters).toHaveLength(1);
    expect(w.complete).toBe(true);
    expect(w.workId).toBe("77");
  });

  it("flags a work still in progress", () => {
    const w = parseWorkPage(IN_PROGRESS);
    expect(w.complete).toBe(false);
    expect(w.chaptersTotal).toBe(5);
  });

  it("refuses a page with fewer chapters than the work has", () => {
    expect(() => parseWorkPage(ONLY_ONE_OF_TWO)).toThrow(/1 of 2 chapters/);
  });

  it("names the cause of pages that aren't a work", () => {
    const kind = (html: string) => {
      try {
        parseWorkPage(html);
      } catch (e) {
        return (e as Ao3PageError).kind;
      }
    };
    expect(kind(LOGIN_PAGE)).toBe("locked");
    expect(kind(CHALLENGE_PAGE)).toBe("blocked");
    expect(kind("<html><body>hello</body></html>")).toBe("unreadable");
  });
});

describe("buildWorkEpub", () => {
  it("makes an EPUB the normal parser reads: story only, chapter titles, work info", async () => {
    const buf = await buildWorkEpub(parseWorkPage(TWO_CHAPTERS));
    const book = await parseEpub(buf, { meta: true });
    expect(book.title).toBe("The Long Way");
    expect(book.author).toBe("quill");
    expect(book.chapters).toHaveLength(2);
    expect(book.chapters[0].title).toBe("Chapter 1: Arrival");
    const text = book.chapters.map((c) => c.text).join("\n");
    expect(text).toContain("The rain fell softly");
    expect(text).toContain("Morning came grey");
    expect(text).not.toMatch(/skip|WORK NOTE|made-up summary|Chapter Text/);
    expect(book.meta).toMatchObject({
      workId: "4001737",
      rating: "Mature",
      words: 1234,
      complete: true,
      source: "ao3-preface",
    });
    expect(book.meta?.summary).toContain("A made-up summary.");
  });

  it("keeps notes when asked to", async () => {
    const buf = await buildWorkEpub(parseWorkPage(TWO_CHAPTERS));
    const book = await parseEpub(buf, { skipNotes: false });
    expect(book.chapters.map((c) => c.text).join("\n")).toContain("CHAPTER NOTE 1");
  });

  it("gives the same bytes (so the same book id) for the same page", async () => {
    const a = await parseEpub(await buildWorkEpub(parseWorkPage(TWO_CHAPTERS)));
    const b = await parseEpub(await buildWorkEpub(parseWorkPage(TWO_CHAPTERS)));
    expect(a.id).toBe(b.id);
  });

  it("keeps italics for the reader", async () => {
    const buf = await buildWorkEpub(parseWorkPage(TWO_CHAPTERS));
    const book = await parseEpub(buf, { format: true });
    expect(JSON.stringify(book.chapters[0].paras)).toContain("waited");
  });
});

describe("fetchWorkPage", () => {
  beforeEach(() => resetAo3Cooldown());
  const reply = (
    body: string,
    init: ResponseInit = {},
    url = "https://archiveofourown.org/works/1",
  ) =>
    (async () =>
      Object.defineProperty(new Response(body, init), "url", {
        value: url,
      })) as unknown as typeof fetch;

  it("asks for the whole work with the adult notice skipped, once, with an honest agent", async () => {
    let seen: { url: string; ua: string } | null = null;
    const f = (async (url: string, init?: RequestInit) => {
      seen = { url, ua: String((init?.headers as Record<string, string>)["User-Agent"]) };
      return Object.defineProperty(new Response(TWO_CHAPTERS), "url", { value: url });
    }) as unknown as typeof fetch;
    expect(await fetchWorkPage("1", f)).toBe(TWO_CHAPTERS);
    expect(seen!.url).toBe(
      "https://archiveofourown.org/works/1?view_full_work=true&view_adult=true",
    );
    expect(seen!.ua).toMatch(/Lamplight/);
  });

  it("reports a login redirect, a 429, a challenge page and a 404", async () => {
    await expect(
      fetchWorkPage(
        "2",
        reply(LOGIN_PAGE, {}, "https://archiveofourown.org/users/login?restricted=true"),
      ),
    ).rejects.toMatchObject({ kind: "locked" });
    await expect(
      fetchWorkPage("3", reply("Retry later", { status: 429, headers: { "retry-after": "120" } })),
    ).rejects.toThrow(/2 minute/);
    await expect(fetchWorkPage("4", reply(CHALLENGE_PAGE, { status: 403 }))).rejects.toMatchObject({
      kind: "blocked",
    });
    await expect(fetchWorkPage("5", reply("nope", { status: 404 }))).rejects.toMatchObject({
      kind: "not-found",
    });
  });

  it("won't follow a redirect off AO3", async () => {
    await expect(
      fetchWorkPage("6", reply("<html></html>", {}, "https://evil.test/works/6")),
    ).rejects.toThrow(/unexpected/);
  });

  it("reuses a page loaded in the last couple of minutes instead of asking AO3 again", async () => {
    let calls = 0;
    const f = (async (url: string) => {
      calls++;
      return Object.defineProperty(new Response(TWO_CHAPTERS), "url", { value: url });
    }) as unknown as typeof fetch;
    await fetchWorkPage("7", f, () => 1000);
    expect(await fetchWorkPage("7", f, () => 60_000)).toBe(TWO_CHAPTERS);
    expect(calls).toBe(1);
    await fetchWorkPage("7", f, () => 200_000);
    expect(calls).toBe(2);
  });
});

describe("fetch diagnostics", () => {
  beforeEach(() => resetAo3Cooldown());

  it("says what AO3 answered, so a refusal can be told from real throttling", async () => {
    const f = (async (url: string) =>
      Object.defineProperty(
        new Response("Retry later", {
          status: 429,
          headers: { server: "cloudflare", "cf-mitigated": "challenge" },
        }),
        "url",
        { value: url },
      )) as unknown as typeof fetch;
    await expect(fetchWorkPage("30", f)).rejects.toThrow(
      /slow down.*AO3 said: status 429, server cloudflare, cf-mitigated challenge/,
    );
  });

  it("reports why the connection itself failed", async () => {
    const f = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(fetchWorkPage("31", f)).rejects.toThrow(/TypeError: fetch failed/);
  });
});

describe("bookmarklet", () => {
  it("is one line that survives being pasted as a bookmark", () => {
    expect(AO3_BOOKMARKLET.startsWith("javascript:")).toBe(true);
    expect(AO3_BOOKMARKLET).not.toMatch(/[\n%]/);
    expect(AO3_BOOKMARKLET).toContain("view_full_work=true");
    // It only reads the page and copies it: nothing is sent to another site.
    expect(AO3_BOOKMARKLET).not.toMatch(/https?:\/\//);
  });
});
