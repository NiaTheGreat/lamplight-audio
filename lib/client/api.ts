/**
 * The browser's side of the server's JSON API. One typed function per endpoint, so screens
 * don't each build URLs, headers and error messages by hand.
 *
 * Failures: a response that isn't ok throws an `ApiError` whose message is the server's own
 * `error` text when it sent one, otherwise the function's fallback. A dropped connection
 * rejects with the browser's own error. Functions marked "soft" never throw.
 *
 * Type-only imports from server files are fine here: they are erased at build time.
 */
import type { CatalogItem, ReadingEntry } from "../catalog/meta";
import type { SpeedStats } from "../eta";
import type { LiveItem, QueueItem } from "../narration/narration";
import type { Pron } from "../pronunciation/pronunciation";
import type { StaleChapter } from "../pronunciation/pronunciation-store";
import type { PronLists } from "../pronunciation/pronlists";
import type { NarratorGroupInfo } from "@/components/useNarrators";
import type { Progress } from "@/components/player/types";
import type { Settings } from "../settings-shared";
import type { BookSummary } from "../types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Why the AO3 import failed, when the server said (e.g. "blocked", "rate-limited", "locked"). */
    readonly kind?: string,
  ) {
    super(message);
  }
}

type Init = {
  method?: "GET" | "PUT" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  noStore?: boolean;
};

/** Send a request, expect JSON back, and turn a failure into an `ApiError`. */
async function call<T>(url: string, init: Init, fallback: string): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? "GET",
    ...(init.body !== undefined
      ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) }
      : {}),
    ...(init.noStore ? { cache: "no-store" as const } : {}),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new ApiError(data?.error ?? fallback, res.status);
  return data as T;
}

/** Like `call`, but a failure of any kind gives `null`. */
async function soft<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

// ---------- Pronunciation ----------

export type BookPronunciation = {
  lines: Pron[];
  list: { id: string; name: string; lines: Pron[] } | null;
  stale: StaleChapter[];
};

export const pronunciationListsOrEmpty = async (): Promise<PronLists> =>
  (await soft<PronLists>("/api/pronunciation-lists")) ?? { lists: [] };
export const getPronunciationLists = () =>
  call<PronLists>("/api/pronunciation-lists", {}, "Couldn't load your lists.");
export const savePronunciationLists = (data: PronLists) =>
  call<PronLists>("/api/pronunciation-lists", { method: "PUT", body: data }, "Couldn't save.");

export const getBookPronunciation = (bookId: string) =>
  call<BookPronunciation>(`/api/books/${bookId}/pronunciation`, {}, "Couldn't load the list.");
export const changeBookPronunciation = (bookId: string, method: "PUT" | "POST", body: unknown) =>
  call<BookPronunciation>(
    `/api/books/${bookId}/pronunciation`,
    { method, body },
    "That didn't work.",
  );

// ---------- Narration ----------

export type QueueState = { items: QueueItem[]; live: LiveItem[]; speed: SpeedStats };
export const getQueue = () =>
  call<QueueState>("/api/queue", { noStore: true }, "Couldn't load the queue.");

export type JobAction = "pause" | "resume" | "cancel";
/** Pause, resume or cancel a book's background narration job. */
export const jobAction = (bookId: string, action: JobAction) =>
  call<unknown>(
    `/api/books/${bookId}/narrate`,
    { method: "PATCH", body: { action } },
    `Couldn't ${action} narration.`,
  );

export const changeNarrator = (bookId: string, narrator: string) =>
  call<unknown>(
    `/api/books/${bookId}/narrator`,
    { method: "PUT", body: { narrator } },
    "Couldn't change the narrator.",
  );

/** Rebuild one narrated chapter's MP3 from its saved pieces. Resolves to the number rebuilt, or null on any failure. */
export async function repairChapter(bookId: string, chapter: number): Promise<number | null> {
  try {
    const data = await call<{ rebuilt?: number }>(
      `/api/books/${bookId}/repair`,
      { method: "POST", body: { chapter } },
      "Couldn't repair that chapter.",
    );
    return data.rebuilt ?? 0;
  } catch {
    return null;
  }
}

// ---------- Books, progress and settings (soft) ----------

export const getBook = (id: string) => soft<BookSummary>(`/api/books/${id}`);
export const getProgress = () => soft<Progress>("/api/progress");
export const getSettings = () => soft<Settings>("/api/settings");
/** Save settings; resolves to what the server kept, or null if it couldn't be reached. */
export async function saveSettings(settings: Settings): Promise<Settings | null> {
  try {
    return await call<Settings>(
      "/api/settings",
      { method: "PUT", body: settings },
      "Couldn't save settings.",
    );
  } catch {
    return null;
  }
}

// ---------- Reference data (soft) ----------

export const getSpeed = async (): Promise<SpeedStats> =>
  (await soft<SpeedStats>("/api/speed")) ?? {};
export type Usage = {
  chars: number;
  usd: number;
  limitUsd: number;
  defaultLimitUsd: number;
  limitSaved: boolean;
};
export const getUsage = () => soft<Usage>("/api/usage");
/** Set the monthly spending limit (null for the default). Throws an `ApiError` with the server's message. */
export const saveBudget = (limitUsd: number | null) =>
  call<Usage>("/api/usage", { method: "PUT", body: { limitUsd } }, "Couldn't save the limit.");
export const getNarrators = () => soft<NarratorGroupInfo[]>("/api/narrators");

// ---------- Browse ----------

export type CatalogResponse = { items: CatalogItem[]; reader: boolean };
export const getCatalog = () => soft<CatalogResponse>("/api/catalog");
export const getReading = async (): Promise<Record<string, ReadingEntry>> =>
  (await soft<Record<string, ReadingEntry>>("/api/reading")) ?? {};
/** The full summary of a fic (the list carries a clipped one). Null if there isn't one. */
export const getFullSummary = async (id: string): Promise<string | null> =>
  (await soft<{ summary: string | null }>(`/api/catalog/${id}`))?.summary ?? null;

/** Read details for books already stored (at most 8 at a time). Resolves to how many were read. */
export async function readDetails(ids: string[]): Promise<number> {
  try {
    const data = await call<{ done: number }>(
      "/api/catalog",
      { method: "POST", body: { ids } },
      "Couldn't read those books' details.",
    );
    return data.done;
  } catch {
    return 0;
  }
}

/** Hand edits to a fic: tags you added, and complete / in progress (null goes back to what the file says). */
export const editFic = (id: string, patch: { userTags?: string[]; complete?: boolean | null }) =>
  call<CatalogItem>(`/api/catalog/${id}`, { method: "PATCH", body: patch }, "Couldn't save that.");

/** Put a fic on the Shelf (before narrating it). */
export const shelveFic = (id: string) =>
  call<{ ok: boolean }>(
    `/api/catalog/${id}`,
    { method: "PATCH", body: { action: "shelve" } },
    "Couldn't add it to your shelf.",
  );

export const removeFic = (id: string) =>
  call<{ ok: boolean }>(`/api/catalog/${id}`, { method: "DELETE" }, "Couldn't remove it.");

/** Where you are in a fic, or mark it finished / unread. Never throws: reading must not break on this. */
export async function saveReading(update: {
  id: string;
  chapter?: number;
  done?: boolean;
  total?: number;
  finished?: boolean;
}): Promise<ReadingEntry | null> {
  try {
    const res = await fetch("/api/reading", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(update),
      keepalive: true,
    });
    return res.ok ? ((await res.json()) as ReadingEntry) : null;
  } catch {
    return null;
  }
}

// ---------- AO3 link import ----------

export type Ao3AddResult =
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

export type Ao3AddOptions = {
  /** A pasted link, or a saved copy of the work's page. */
  link?: string;
  /** The text of a work page copied from the reader's browser. */
  html?: string;
  file?: File;
  browse: boolean;
  skipNotes?: boolean;
  voice?: string;
  pronList?: string;
  allowWip?: boolean;
};

/** Add an AO3 work from a link (the server loads the page once) or from a saved page. */
export async function addAo3(o: Ao3AddOptions): Promise<Ao3AddResult> {
  const common = { skipNotes: o.skipNotes !== false, browse: o.browse, allowWip: !!o.allowWip };
  let res: Response;
  if (o.file) {
    const form = new FormData();
    form.append("file", o.file);
    form.append("skipNotes", String(common.skipNotes));
    form.append("browse", String(common.browse));
    form.append("allowWip", String(common.allowWip));
    if (o.voice) form.append("voice", o.voice);
    if (o.pronList) form.append("pronList", o.pronList);
    res = await fetch("/api/ao3", { method: "POST", body: form });
  } else {
    res = await fetch("/api/ao3", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...common,
        link: o.link,
        html: o.html,
        voice: o.voice,
        pronList: o.pronList,
      }),
    });
  }
  const data = (await res.json().catch(() => null)) as
    (Ao3AddResult & { error?: string; kind?: string }) | null;
  if (!res.ok || !data) {
    throw new ApiError(
      data?.error ?? `Couldn't add that work (${res.status}).`,
      res.status,
      data?.kind,
    );
  }
  return data;
}
