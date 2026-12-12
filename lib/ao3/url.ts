/** Hosts AO3 answers on. Only the first is ever fetched; the others are accepted in a pasted link. */
const AO3_HOSTS = /^(?:www\.)?(?:archiveofourown\.(?:org|com|net)|ao3\.org)$/i;

/**
 * The work number in whatever the reader pasted: `archiveofourown.org/works/123`, a chapter link
 * (`/works/123/chapters/456`), a link with `?view_adult=true` or `#workskin`, or no scheme at all.
 * Returns null for anything else (series, users, other sites), so the server never fetches an
 * address the reader typed.
 */
export function parseAo3Url(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!AO3_HOSTS.test(url.hostname)) return null;
  const m = url.pathname.match(/^\/works\/(\d{1,12})(?:\/|$)/);
  return m ? m[1] : null;
}
