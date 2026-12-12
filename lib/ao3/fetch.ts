import { Ao3PageError, checkPage } from "./page";

/** The biggest page we'll read. A very long work is a few MB of HTML. */
export const MAX_PAGE_BYTES = 25_000_000;

const USER_AGENT = "Lamplight personal audiobook tool (one page per link the owner pastes)";
const TIMEOUT_MS = 40_000;
/**
 * A page just loaded is kept this long, so "Add anyway" after a work-in-progress warning, a double
 * tap or a retry reuses it instead of asking AO3 again.
 */
const KEEP_MS = 2 * 60_000;
const recent = new Map<string, { at: number; html: string }>();

type FetchLike = typeof fetch;

/** AO3's address. `AO3_BASE_URL` points tests at a local stand-in; it is never set in production. */
const base = () => (process.env.AO3_BASE_URL || "https://archiveofourown.org").replace(/\/$/, "");
const fullWorkUrl = (workId: string) =>
  `${base()}/works/${workId}?view_full_work=true&view_adult=true`;

/** Forget the recently loaded pages (tests). */
export const resetAo3Cooldown = () => recent.clear();

/**
 * Fetch the entire-work page of one AO3 work: a single GET to archiveofourown.org, never to a
 * host the reader typed. No retries (the reader can try again); a 429's Retry-After is reported.
 */
export async function fetchWorkPage(
  workId: string,
  doFetch: FetchLike = fetch,
  now: () => number = Date.now,
): Promise<string> {
  const kept = recent.get(workId);
  if (kept && now() - kept.at < KEEP_MS) return kept.html;

  let res: Response;
  try {
    res = await doFetch(fullWorkUrl(workId), {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const why = err instanceof Error ? `${err.name}: ${err.message}` : "unknown error";
    console.warn(`[ao3] work ${workId}: request failed (${why})`);
    throw new Ao3PageError(
      `Couldn't reach AO3 from the server (it may be down or blocking us; ${why}). Try again, or copy the page from your browser and paste it here.`,
      "blocked",
    );
  }

  // What AO3 (or the Cloudflare in front of it) said, kept short: shown with the error and logged,
  // so a refusal can be told from real throttling.
  const header = (name: string) => res.headers.get(name);
  const diag = [
    `status ${res.status}`,
    header("server") && `server ${header("server")}`,
    header("cf-mitigated") && `cf-mitigated ${header("cf-mitigated")}`,
    header("retry-after") && `retry-after ${header("retry-after")}`,
  ]
    .filter(Boolean)
    .join(", ");
  const fail = (message: string, kind: Ao3PageError["kind"], body = "") => {
    const snippet = body
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160);
    console.warn(`[ao3] work ${workId}: ${kind} (${diag}) ${res.url} ${snippet}`);
    return new Ao3PageError(`${message} (AO3 said: ${diag}.)`, kind);
  };

  const host = (() => {
    try {
      return new URL(res.url || base()).hostname;
    } catch {
      return "";
    }
  })();
  if (host && host !== new URL(base()).hostname) {
    throw fail("AO3 sent us somewhere unexpected, so nothing was loaded.", "unreadable");
  }
  if (/\/users\/login/i.test(res.url)) {
    throw fail(
      "This work is only visible to logged-in AO3 members. Open it in your browser, copy the page, and paste it here.",
      "locked",
    );
  }
  const declared = Number(res.headers.get("content-length"));
  if (declared > MAX_PAGE_BYTES) throw fail("That page is too big to read.", "unreadable");
  const html = await res.text().catch(() => "");
  if (html.length > MAX_PAGE_BYTES) throw fail("That page is too big to read.", "unreadable");

  if (res.status === 404)
    throw fail("AO3 says that work doesn't exist (or was removed).", "not-found", html);
  if (res.status === 429) {
    const wait = Number(res.headers.get("retry-after"));
    throw fail(
      wait > 0
        ? `AO3 asked us to slow down. Try again in about ${Math.ceil(wait / 60)} minute(s).`
        : "AO3 asked us to slow down. Try again in a few minutes.",
      "rate-limited",
      html,
    );
  }
  // A challenge, "retry later" or login page says why; otherwise it must be a work.
  try {
    if (!res.ok && !html.includes("<"))
      throw new Ao3PageError("AO3 answered with an error.", "blocked");
    if (html.includes("<")) checkPage(html);
  } catch (err) {
    if (err instanceof Ao3PageError) throw fail(err.message, err.kind, html);
    throw err;
  }
  if (!res.ok) {
    throw fail(
      "AO3 answered with an error. Try again later, or copy the page from your browser and paste it here.",
      "blocked",
      html,
    );
  }
  recent.set(workId, { at: now(), html });
  return html;
}
