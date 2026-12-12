import { NextResponse } from "next/server";
import { Ao3PageError } from "@/lib/ao3/page";
import { importAo3 } from "@/lib/ao3/import";
import { MAX_PAGE_BYTES } from "@/lib/ao3/fetch";
import { sanitizeVoice } from "@/lib/storage/settings";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Add an AO3 work. Either JSON `{ link, ... }` (the server loads the work's page once), JSON
 * `{ html, ... }` (a page copied from the reader's own browser, with the same options), or multipart form data with a saved copy of the page as
 * `file` (for locked works, or when AO3 won't talk to the server). Answers `{status: "added" |
 * "exists" | "wip", ...}`; a work still in progress is only added with `allowWip`.
 */
export async function POST(req: Request) {
  let link: string | undefined;
  let html: string | undefined;
  let skipNotes = true;
  let voice: string | undefined;
  let pronChoice: unknown;
  let browseOnly = false;
  let allowWip = false;

  if ((req.headers.get("content-type") ?? "").includes("application/json")) {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || (typeof body.link !== "string" && typeof body.html !== "string")) {
      return NextResponse.json({ error: "Paste a link to an AO3 work." }, { status: 400 });
    }
    if (typeof body.html === "string") {
      if (body.html.length > MAX_PAGE_BYTES) {
        return NextResponse.json({ error: "That page is too big to read." }, { status: 413 });
      }
      html = body.html;
    } else {
      link = body.link as string;
    }
    skipNotes = body.skipNotes !== false;
    voice = sanitizeVoice(body.voice);
    pronChoice = body.pronList;
    browseOnly = body.browse === true;
    allowWip = body.allowWip === true;
  } else {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ error: "Couldn't read the upload." }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose the saved AO3 page first." }, { status: 400 });
    }
    if (file.size > MAX_PAGE_BYTES) {
      return NextResponse.json({ error: "That file is too big to read." }, { status: 413 });
    }
    html = await file.text();
    skipNotes = form.get("skipNotes") !== "false";
    voice = sanitizeVoice(form.get("voice"));
    pronChoice = form.get("pronList") ?? undefined;
    browseOnly = form.get("browse") === "true";
    allowWip = form.get("allowWip") === "true";
  }

  try {
    const result = await importAo3({
      link,
      html,
      skipNotes,
      voice,
      pronChoice,
      browseOnly,
      allowWip,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof Ao3PageError) {
      return NextResponse.json({ error: err.message, kind: err.kind }, { status: 422 });
    }
    const message = err instanceof Error ? err.message : "Couldn't add that work.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
