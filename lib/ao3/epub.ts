import JSZip from "jszip";
import * as cheerio from "cheerio";
import type { Ao3Work } from "./page";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Page HTML made safe to write into an EPUB: no scripts, images or inline styles. */
function safe(html: string | undefined): string {
  if (!html) return "";
  const $ = cheerio.load(`<div id="r">${html}</div>`);
  $("script, style, iframe, object, embed, img, svg, audio, video, link").remove();
  $("#r *").each((_, el) => {
    for (const name of Object.keys((el as { attribs?: Record<string, string> }).attribs ?? {})) {
      if (name !== "href") $(el).removeAttr(name);
    }
  });
  $("#r a").each((_, a) => {
    if (!/^https?:/i.test($(a).attr("href") ?? "")) $(a).removeAttr("href");
  });
  return $("#r").html() ?? "";
}

const page = (title: string, body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${esc(title)}</title></head><body>${body}</body></html>`;

const list = (label: string, items: string[]) =>
  items.length
    ? `<dt>${label}:</dt><dd>${items.map((t) => `<a class="tag" href="#">${esc(t)}</a>`).join(", ")}</dd>`
    : "";

/** The work-info block, shaped like the one in AO3's own downloads so Browse reads it unchanged. */
function prefaceHtml(work: Ao3Work): string {
  const stats = [
    work.published ? `Published: ${work.published}` : "",
    work.complete && work.updated
      ? `Completed: ${work.updated}`
      : work.updated && work.updated !== work.published
        ? `Updated: ${work.updated}`
        : "",
    work.words != null ? `Words: ${work.words.toLocaleString("en-US")}` : "",
    work.chaptersPosted != null
      ? `Chapters: ${work.chaptersPosted}/${work.chaptersTotal ?? "?"}`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  return `<div class="meta group"><h1>${esc(work.title)}</h1>
<p>Posted originally on the <a href="https://archiveofourown.org/works/${work.workId ?? ""}">Archive of Our Own</a>.</p>
<div class="byline">by ${esc(work.author ?? "Anonymous")}</div>
<dl class="tags">${work.rating ? `<dt>Rating:</dt><dd>${esc(work.rating)}</dd>` : ""}${list("Archive Warning", work.warnings)}${list("Category", work.category)}${list("Fandom", work.fandoms)}${list("Relationship", work.relationships)}${list("Characters", work.characters)}${list("Additional Tags", work.tags)}${work.language ? `<dt>Language:</dt><dd>${esc(work.language)}</dd>` : ""}${work.series ? `<dt>Series:</dt><dd>${esc(work.series)}</dd>` : ""}<dt>Stats:</dt><dd>${esc(stats)}</dd></dl></div>
${work.summaryHtml ? `<p>Summary</p><blockquote class="userstuff">${safe(work.summaryHtml)}</blockquote>` : ""}`;
}

/** Notes sit in `.meta` groups, which note-skipping removes (see `extractChapter` in lib/epub.ts). */
function chapterHtml(c: Ao3Work["chapters"][number]): string {
  const meta = [
    c.summaryHtml
      ? `<div class="summary"><h3>Chapter Summary</h3><blockquote>${safe(c.summaryHtml)}</blockquote></div>`
      : "",
    c.notesHtml
      ? `<div class="notes"><h3>Chapter Notes</h3><blockquote>${safe(c.notesHtml)}</blockquote></div>`
      : "",
  ].join("");
  const end = c.endNotesHtml
    ? `<div class="meta"><div class="notes"><h3>Chapter End Notes</h3><blockquote>${safe(c.endNotesHtml)}</blockquote></div></div>`
    : "";
  return `<h2>${esc(c.title)}</h2>${meta ? `<div class="meta">${meta}</div>` : ""}<div class="userstuff">${safe(c.bodyHtml)}</div>${end}`;
}

/**
 * An EPUB for a work read from AO3's page: a preface with the work info, then one file per chapter.
 * The same page always gives the same bytes (fixed file dates), so the book id stays put.
 */
export async function buildWorkEpub(work: Ao3Work): Promise<Buffer> {
  const zip = new JSZip();
  const opts = { date: new Date(0) };
  zip.file("mimetype", "application/epub+zip", opts);
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    opts,
  );
  const files = work.chapters.map((_, i) => `chapter_${String(i + 1).padStart(3, "0")}.xhtml`);
  const id = work.workId ? `urn:ao3:${work.workId}` : `urn:lamplight:${esc(work.title)}`;
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="uid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">${id}</dc:identifier><dc:title>${esc(work.title)}</dc:title>${work.author ? `<dc:creator>${esc(work.author)}</dc:creator>` : ""}${/^english/i.test(work.language ?? "") ? "<dc:language>en</dc:language>" : ""}</metadata>
<manifest><item id="preface" href="preface.xhtml" media-type="application/xhtml+xml"/>${files.map((f, i) => `<item id="c${i}" href="${f}" media-type="application/xhtml+xml"/>`).join("")}</manifest>
<spine><itemref idref="preface"/>${files.map((_, i) => `<itemref idref="c${i}"/>`).join("")}</spine></package>`,
    opts,
  );
  zip.file("OEBPS/preface.xhtml", page(work.title, prefaceHtml(work)), opts);
  work.chapters.forEach((c, i) =>
    zip.file(`OEBPS/${files[i]}`, page(c.title, chapterHtml(c)), opts),
  );
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
