import { parseEpub } from "@/lib/epub";
import { getSettings } from "@/lib/storage/settings";
import { deleteObject, getObject, putObject } from "@/lib/storage/storage";
import { listForUpload } from "@/lib/pronunciation/pronlists";
import { readerEnabled } from "@/lib/reader/flag";
import { saveReaderBook } from "@/lib/reader/store";
import { toItem, upsertItem } from "@/lib/catalog/store";
import { summarize, type Book, type BookSummary, type LibraryEntry } from "@/lib/types";

export type AddOptions = {
  skipNotes: boolean;
  /** A narrator id the caller has already checked; undefined uses the Settings narrator. */
  voice?: string;
  /** Pronunciation list choice as the upload form sends it. */
  pronChoice?: unknown;
  /** Kept in the catalog but not put on the Shelf until narration starts (added from Browse). */
  browseOnly?: boolean;
};

/**
 * Parse an EPUB and save it: the book, the library entry (unless browse-only), the catalog item
 * and the reader's copy. Shared by uploads and the AO3 link import so both end up identical.
 * Throws with a message fit to show when the file can't be read.
 */
export async function addEpubBook(buf: Buffer, opts: AddOptions): Promise<BookSummary> {
  const { skipNotes, voice: chosenVoice, pronChoice, browseOnly = false } = opts;
  const reading = readerEnabled();
  const book = await parseEpub(buf, { skipNotes, format: reading, meta: true });
  // The reader's formatted copy is kept apart from the book (see lib/reader/store.ts).
  const readerParas = book.chapters.map((c) => c.paras ?? []);
  for (const c of book.chapters) delete c.paras;
  // The work's details go to the catalog, not into the saved book.
  const meta = book.meta;
  delete book.meta;
  // A book keeps the voice it was first added with, so it never changes mid-story.
  const existing = await getObject(`books/${book.id}.json`);
  const previous = existing ? (JSON.parse(existing.toString("utf8")) as Book) : undefined;
  book.voice = previous?.voice ?? chosenVoice ?? (await getSettings()).voice;
  if (previous) {
    // Adding the same EPUB again keeps what's been set up for it.
    book.pronList = previous.pronList;
    book.pronunciations = previous.pronunciations;
    book.frozen = previous.frozen;
  } else {
    // The chosen (or automatic) list is copied in now; later edits to the list don't reach this fic.
    const list = await listForUpload(pronChoice);
    if (list) book.pronList = { id: list.id, name: list.name, lines: list.lines };
  }
  await putObject(`books/${book.id}.json`, JSON.stringify(book), "application/json");
  // A re-upload can change a chapter's text (e.g. the notes setting), so forget where its audio was.
  await deleteObject(`keys/${book.id}.json`).catch(() => {});
  const entry: LibraryEntry = {
    id: book.id,
    title: book.title,
    author: book.author,
    chapterCount: book.chapters.length,
    voice: book.voice,
    addedAt: Date.now(),
    chars: book.chapters.map((c) => c.text.length),
  };
  // A fic added through Browse stays off the Shelf (and one already on it is left as it is).
  if (!browseOnly) {
    await putObject(`library/${book.id}.json`, JSON.stringify(entry), "application/json");
  }
  if (meta) await upsertItem(toItem(book, meta, entry.addedAt), meta.summary);
  // The reader keeps the EPUB and its formatted chapters. It must never stop a book being added.
  if (reading) await saveReaderBook(book.id, buf, readerParas).catch(() => {});
  return summarize(book);
}
