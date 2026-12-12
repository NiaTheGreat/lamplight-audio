/** Made-up AO3 "entire work" pages, shaped like AO3's markup. */
const head = (title: string) =>
  `<!DOCTYPE html><html><head><title>${title} - Archive of Our Own</title></head><body><div id="main" class="works-show region">`;

const meta = (chapters: string, status = "Completed: 2021-03-02") => `
<div class="wrapper"><dl class="work meta group">
  <dt class="rating tags">Rating:</dt><dd class="rating tags"><ul class="commas"><li><a class="tag" href="#">Mature</a></li></ul></dd>
  <dt class="warning tags">Archive Warning:</dt><dd class="warning tags"><ul class="commas"><li><a class="tag" href="#">No Archive Warnings Apply</a></li></ul></dd>
  <dt class="category tags">Category:</dt><dd class="category tags"><ul class="commas"><li><a class="tag" href="#">Gen</a></li></ul></dd>
  <dt class="fandom tags">Fandom:</dt><dd class="fandom tags"><ul class="commas"><li><a class="tag" href="#">Harbor Lights (TV)</a></li></ul></dd>
  <dt class="relationship tags">Relationship:</dt><dd class="relationship tags"><ul class="commas"><li><a class="tag" href="#">Imogen Vale/Tomas Reyes</a></li></ul></dd>
  <dt class="character tags">Characters:</dt><dd class="character tags"><ul class="commas"><li><a class="tag" href="#">Imogen Vale</a></li><li><a class="tag" href="#">Tomas Reyes</a></li></ul></dd>
  <dt class="freeform tags">Additional Tags:</dt><dd class="freeform tags"><ul class="commas"><li><a class="tag" href="#">Slow Burn</a></li></ul></dd>
  <dt class="language">Language:</dt><dd class="language" lang="en">English</dd>
  <dt class="stats">Stats:</dt><dd class="stats"><dl class="stats">
    <dt class="published">Published:</dt><dd class="published">2020-01-05</dd>
    <dt class="status">${status.split(":")[0]}:</dt><dd class="status">${status.split(": ")[1]}</dd>
    <dt class="words">Words:</dt><dd class="words">1,234</dd>
    <dt class="chapters">Chapters:</dt><dd class="chapters">${chapters}</dd></dl></dd>
</dl></div>`;

const preface = (summary: string) => `
<div class="preface group"><h2 class="title heading">The Long Way</h2>
<h3 class="byline heading"><a rel="author" href="/users/quill/pseuds/quill">quill</a></h3>
<div class="summary module"><h3 class="heading">Summary:</h3><blockquote class="userstuff"><p>${summary}</p></blockquote></div>
<div class="notes module"><h3 class="heading">Notes:</h3><blockquote class="userstuff"><p>WORK NOTE do not read aloud.</p></blockquote></div></div>`;

const chapter = (n: number, name: string, body: string) => `
<div class="chapter" id="chapter-${n}">
  <div class="chapter preface group"><h3 class="title"><a href="/works/4001737/chapters/${n}00">Chapter ${n}</a>: ${name}</h3>
    <div id="summary" class="summary module"><h3 class="heading">Chapter Summary:</h3><blockquote class="userstuff"><p>CHAPTER SUMMARY ${n} skip.</p></blockquote></div>
    <div id="notes" class="notes module"><h3 class="heading">Chapter Notes:</h3><blockquote class="userstuff"><p>CHAPTER NOTE ${n} skip.</p></blockquote></div>
  </div>
  <div class="userstuff module" role="article"><h3 class="landmark heading" id="work">Chapter Text</h3>${body}</div>
  <div class="chapter preface group"><div class="end notes module" id="chapter_${n}_endnotes"><h3 class="heading">Notes:</h3><blockquote class="userstuff"><p>CHAPTER END NOTE ${n} skip.</p></blockquote></div></div>
</div>`;

export const STORY1 =
  "<p>The rain fell softly on the old house, and nobody came to the door for a long while.</p><p>She <em>waited</em> by the window.</p>";
export const STORY2 =
  "<p>Morning came grey and slow, and the harbor bells rang across the water twice.</p>";

export const TWO_CHAPTERS = `${head("The Long Way")}${preface("A made-up summary.")}${meta("2/2")}
<div id="workskin"><div id="chapters" class="userstuff">${chapter(1, "Arrival", STORY1)}${chapter(2, "Harbor", STORY2)}</div></div></div>
<a href="https://archiveofourown.org/works/4001737">link</a></body></html>`;

export const ONE_SHOT = `${head("Short One")}${preface("Tiny.")}${meta("1/1", "Published: 2020-01-05")}
<div id="workskin"><div id="chapters" class="userstuff"><div class="userstuff module" role="article"><h3 class="landmark heading" id="work">Work Text:</h3>${STORY1}</div></div></div></div>
<link rel="canonical" href="https://archiveofourown.org/works/77"></body></html>`;

export const IN_PROGRESS = TWO_CHAPTERS.replace("2/2", "2/5").replace("Completed", "Updated");

export const ONLY_ONE_OF_TWO = `${head("The Long Way")}${preface("x")}${meta("2/2")}
<div id="chapters" class="userstuff">${chapter(1, "Arrival", STORY1)}</div></div></body></html>`;

export const LOGIN_PAGE = `<html><head><title>New Session | Archive of Our Own</title></head><body><div id="main"><form id="new_user_session"></form><form id="loginform"></form></div></body></html>`;
export const CHALLENGE_PAGE = `<html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>`;
