import { NextResponse } from "next/server";
import { addEpubBook } from "@/lib/storage/addbook";
import { sanitizeVoice } from "@/lib/storage/settings";
import { deleteObject, getObject, listKeys } from "@/lib/storage/storage";
import { isUploadKey } from "@/lib/storage/uploads";
import { BOOK_ID_RE, type LibraryEntry } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

/** The saved library, newest first. */
export async function GET() {
  let keys: string[];
  try {
    keys = await listKeys("library/");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't read the library.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
  const entries: (LibraryEntry | null)[] = await Promise.all(
    keys.map(async (key) => {
      try {
        const raw = await getObject(key);
        if (!raw) return null;
        return JSON.parse(raw.toString("utf8")) as LibraryEntry;
      } catch {
        // One unreadable entry must not hide the book or break the whole shelf.
        // Show a placeholder; opening the book rebuilds its entry.
        const id = key.replace(/^library\//, "").replace(/\.json$/, "");
        if (!BOOK_ID_RE.test(id)) return null;
        return {
          id,
          title: "Couldn't read this book's details. Tap to repair.",
          chapterCount: 0,
          addedAt: 0,
        };
      }
    }),
  );
  const books = entries.filter((e): e is LibraryEntry => e !== null);
  books.sort((a, b) => b.addedAt - a.addedAt);
  return NextResponse.json(books, { headers: { "Cache-Control": "no-store" } });
}

/**
 * Add an EPUB. Either the file is posted here as multipart form data (small
 * files), or JSON `{ uploadKey, skipNotes }` names a file the browser already
 * uploaded straight to storage (large files, which Vercel won't accept in a body).
 */
export async function POST(req: Request) {
  let buf: Buffer;
  let skipNotes = true;
  let chosenVoice: string | undefined;
  let uploadKey: string | null = null;
  let pronChoice: unknown;
  // Added from Browse: kept in the catalog, not put on the Shelf until it is narrated.
  let browseOnly = false;

  if ((req.headers.get("content-type") ?? "").includes("application/json")) {
    const body = (await req.json().catch(() => null)) as {
      uploadKey?: unknown;
      skipNotes?: unknown;
      voice?: unknown;
      pronList?: unknown;
      browse?: unknown;
    } | null;
    if (!body || !isUploadKey(body.uploadKey)) {
      return NextResponse.json({ error: "Couldn't find that upload." }, { status: 400 });
    }
    uploadKey = body.uploadKey;
    skipNotes = body.skipNotes !== false;
    chosenVoice = sanitizeVoice(body.voice);
    pronChoice = body.pronList;
    browseOnly = body.browse === true;
    let stored: Buffer | null;
    try {
      stored = await getObject(uploadKey);
    } catch {
      return NextResponse.json(
        { error: "Couldn't read the uploaded file from storage." },
        { status: 502 },
      );
    }
    if (!stored) {
      return NextResponse.json(
        { error: "The uploaded file wasn't found. Try uploading it again." },
        { status: 404 },
      );
    }
    buf = stored;
  } else {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ error: "Couldn't read the upload." }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose an EPUB file first." }, { status: 400 });
    }
    skipNotes = form.get("skipNotes") !== "false";
    chosenVoice = sanitizeVoice(form.get("voice"));
    pronChoice = form.get("pronList") ?? undefined;
    browseOnly = form.get("browse") === "true";
    buf = Buffer.from(await file.arrayBuffer());
  }

  try {
    return NextResponse.json(
      await addEpubBook(buf, { skipNotes, voice: chosenVoice, pronChoice, browseOnly }),
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't read that EPUB.";
    return NextResponse.json({ error: message }, { status: 422 });
  } finally {
    // The raw upload has served its purpose either way.
    if (uploadKey) await deleteObject(uploadKey).catch(() => {});
  }
}
