import * as cheerio from "cheerio";

/** One chapter of a work as AO3's page shows it (HTML kept as the author wrote it). */
export type Ao3Chapter = {
  title: string;
  summaryHtml?: string;
  notesHtml?: string;
  endNotesHtml?: string;
  bodyHtml: string;
};

export type Ao3Work = {
  workId?: string;
  title: string;
  author?: string;
  summaryHtml?: string;
  rating?: string;
  warnings: string[];
  category: string[];
  fandoms: string[];
  relationships: string[];
  characters: string[];
  tags: string[];
  language?: string;
  series?: string;
  published?: string;
  updated?: string;
  words?: number;
  /** The "n/m" in the chapter count: n chapters posted, m planned (undefined for "?"). */
  chaptersPosted?: number;
  chaptersTotal?: number;
  complete: boolean;
  chapters: Ao3Chapter[];
};

/** Why a page couldn't be turned into a book, in words for the reader. */
export class Ao3PageError extends Error {
  constructor(
    message: string,
    readonly kind: "locked" | "blocked" | "rate-limited" | "not-found" | "unreadable" | "partial",
  ) {
    super(message);
  }
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Tell the pages that aren't a work (login wall, challenge page, "retry later") from one that is. */
export function checkPage(html: string): void {
  const $ = cheerio.load(html);
  const title = clean($("title").first().text());
  if (/just a moment|attention required|are you a robot|verify you are human/i.test(title)) {
    throw new Ao3PageError(
      "AO3 asked the server to prove it's a person, so it couldn't load the work. Copy the page from your browser and paste it into Lamplight instead.",
      "blocked",
    );
  }
  if (
    /retry later/i.test(title) ||
    /rate limit/i.test($("#main, body").first().text().slice(0, 600))
  ) {
    throw new Ao3PageError(
      "AO3 asked us to slow down. Try again in a few minutes.",
      "rate-limited",
    );
  }
  if ($("#chapters, .work.meta, dl.work").length === 0) {
    if (
      $("form#new_user, form#loginform, #user_session_login").length ||
      /new session/i.test(title)
    ) {
      throw new Ao3PageError(
        "This work is only visible to logged-in AO3 members. Open it in your browser, copy the page, and paste it into Lamplight.",
        "locked",
      );
    }
    if (/error 404|page not found|doesn't exist/i.test(title + $("#main h2").first().text())) {
      throw new Ao3PageError("AO3 says that work doesn't exist (or was removed).", "not-found");
    }
    throw new Ao3PageError("That page doesn't look like an AO3 work.", "unreadable");
  }
}

const tagList = ($: cheerio.CheerioAPI, cls: string) => [
  ...new Set(
    $(`dl.work dd.${cls} a, .work.meta dd.${cls} a`)
      .map((_, a) => clean($(a).text()))
      .get()
      .filter(Boolean),
  ),
];

/** Inner HTML of a chapter's text, without AO3's screen-reader landmark headings and scripts. */
function bodyOf($: cheerio.CheerioAPI, el: ReturnType<cheerio.CheerioAPI>): string {
  const copy = el.clone();
  copy.find("h3.landmark, .landmark, script, style, iframe, noscript").remove();
  return (copy.html() ?? "").trim();
}

function blockOf(
  $: cheerio.CheerioAPI,
  root: ReturnType<cheerio.CheerioAPI>,
  sel: string,
): string | undefined {
  const box = root.find(sel).first();
  if (!box.length) return undefined;
  const q = box.find("blockquote").first();
  const html = (q.length ? q.html() : box.clone().find("h3.heading").remove().end().html()) ?? "";
  return html.trim() ? html.trim() : undefined;
}

/**
 * Read an AO3 work page (the "entire work" view, or a saved copy of it). Written from AO3's usual
 * markup, which `tests/ao3.test.ts` pins with made-up works. Throws Ao3PageError for pages that
 * aren't a readable work.
 */
export function parseWorkPage(html: string): Ao3Work {
  checkPage(html);
  const $ = cheerio.load(html);

  const title = clean($(".preface.group h2.title, h2.title.heading").first().text());
  if (!title) throw new Ao3PageError("Couldn't find the work's title on that page.", "unreadable");
  const authors = $(".preface.group .byline a[rel=author], h3.byline a[rel=author]")
    .map((_, a) => clean($(a).text()))
    .get();
  const author = authors.length
    ? [...new Set(authors)].join(", ")
    : $(".byline").first().text().trim() || undefined;

  const work: Ao3Work = {
    title,
    author: author ? clean(author) : undefined,
    rating: tagList($, "rating")[0],
    warnings: tagList($, "warning"),
    category: tagList($, "category"),
    fandoms: tagList($, "fandom"),
    relationships: tagList($, "relationship"),
    characters: tagList($, "character"),
    tags: tagList($, "freeform"),
    language: clean($("dl.work dd.language, .work.meta dd.language").first().text()) || undefined,
    series: clean($("dl.work dd.series, .work.meta dd.series").first().text()) || undefined,
    complete: false,
    chapters: [],
  };

  // The work's own summary sits in the preface block at the top (not the chapter summaries).
  const top = $(".preface.group").first();
  work.summaryHtml = blockOf($, top, ".summary") ?? undefined;

  const stat = (cls: string) => clean($(`dl.stats dd.${cls}`).first().text()) || undefined;
  work.published = stat("published")?.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  work.updated = (stat("status") ?? stat("published"))?.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  const words = stat("words");
  if (words && /^[\d,]+$/.test(words)) work.words = Number(words.replace(/,/g, ""));
  const ch = stat("chapters")?.match(/(\d+)\s*\/\s*(\d+|\?)/);
  if (ch) {
    work.chaptersPosted = Number(ch[1]);
    work.chaptersTotal = ch[2] === "?" ? undefined : Number(ch[2]);
    work.complete = ch[2] !== "?" && ch[1] === ch[2];
  }

  const canonical = html.match(/archiveofourown\.org\/works\/(\d+)/i);
  if (canonical) work.workId = canonical[1];

  // Chapters: one `div.chapter` each in the entire-work view; a one-shot has just the text box.
  const chapterBoxes = $("#chapters > .chapter, #chapters div.chapter[id^='chapter-']").filter(
    (_, el) =>
      $(el).children(".userstuff, .preface").length > 0 || $(el).find(".userstuff").length > 0,
  );
  const seen = new Set<unknown>();
  chapterBoxes.each((i, el) => {
    if (seen.has(el)) return;
    seen.add(el);
    const box = $(el);
    const head = box.find(".chapter.preface.group").first();
    const headTitle = clean(head.find("h3.title").first().text());
    const text = box.find(".userstuff.module[role=article], div.userstuff.module").first();
    const bodyEl = text.length ? text : box.children(".userstuff").first();
    if (!bodyEl.length) return;
    work.chapters.push({
      title: headTitle || `Chapter ${i + 1}`,
      summaryHtml: blockOf($, head, ".summary"),
      notesHtml: blockOf($, head, ".notes:not(.end)"),
      endNotesHtml: blockOf($, box, ".end.notes, #endnotes"),
      bodyHtml: bodyOf($, bodyEl),
    });
  });
  if (work.chapters.length === 0) {
    const text = $("#chapters .userstuff.module, #chapters .userstuff").first();
    if (!text.length)
      throw new Ao3PageError("Couldn't find the story text on that page.", "unreadable");
    work.chapters.push({
      title: "Chapter 1",
      notesHtml: blockOf($, top, ".notes:not(.end)"),
      endNotesHtml: blockOf($, $("body"), ".end.notes"),
      bodyHtml: bodyOf($, text),
    });
  }
  work.chapters = work.chapters.filter((c) => c.bodyHtml.replace(/<[^>]*>|\s/g, "").length > 0);
  if (work.chapters.length === 0) {
    throw new Ao3PageError("That page has no story text on it.", "unreadable");
  }

  if (work.chaptersPosted && work.chapters.length < work.chaptersPosted) {
    throw new Ao3PageError(
      `That page has ${work.chapters.length} of ${work.chaptersPosted} chapters. Open the whole work ("Entire Work") and try again.`,
      "partial",
    );
  }
  return work;
}
