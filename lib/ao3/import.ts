import { readCatalog } from "@/lib/catalog/store";
import { addEpubBook, type AddOptions } from "@/lib/storage/addbook";
import type { BookSummary } from "@/lib/types";
import { buildWorkEpub } from "./epub";
import { fetchWorkPage } from "./fetch";
import { Ao3PageError, parseWorkPage } from "./page";
import { parseAo3Url } from "./url";

export type Ao3Result =
  | { status: "added"; book: BookSummary; words?: number; complete: boolean }
  | { status: "exists"; id: string; title: string }
  | {
      status: "wip";
      title: string;
      author?: string;
      chaptersPosted?: number;
      chaptersTotal?: number;
      words?: number;
    };

export type Ao3Request = Omit<AddOptions, "browseOnly"> & {
  browseOnly: boolean;
  /** A pasted link, or the text of a page the reader saved. */
  link?: string;
  html?: string;
  /** Add a work that isn't finished yet. */
  allowWip: boolean;
};

async function known(workId: string | undefined) {
  if (!workId) return null;
  const { items } = await readCatalog();
  return items.find((i) => i.workId === workId) ?? null;
}

/** Add an AO3 work from a link (fetched) or from a saved copy of its page. */
export async function importAo3(req: Ao3Request, doFetch?: typeof fetch): Promise<Ao3Result> {
  let html = req.html;
  let workId: string | undefined;
  if (html === undefined) {
    workId = parseAo3Url(req.link ?? "") ?? undefined;
    if (!workId) {
      throw new Ao3PageError(
        "That doesn't look like a link to an AO3 work (archiveofourown.org/works/…).",
        "unreadable",
      );
    }
    // Already here: no need to ask AO3 again.
    const have = await known(workId);
    if (have) return { status: "exists", id: have.id, title: have.title };
    html = await fetchWorkPage(workId, doFetch);
  }

  const work = parseWorkPage(html);
  workId = work.workId ?? workId;
  if (req.html !== undefined) {
    const have = await known(workId);
    if (have) return { status: "exists", id: have.id, title: have.title };
  }
  if (!work.complete && !req.allowWip) {
    return {
      status: "wip",
      title: work.title,
      author: work.author,
      chaptersPosted: work.chaptersPosted,
      chaptersTotal: work.chaptersTotal,
      words: work.words,
    };
  }
  work.workId = workId;
  const book = await addEpubBook(await buildWorkEpub(work), req);
  return { status: "added", book, words: work.words, complete: work.complete };
}
