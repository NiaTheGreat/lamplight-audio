// A stand-in for OpenAI's speech endpoint (and for AO3's work pages), for browser tests. It answers every request with
// silent MP3 audio long enough to pass the app's "too little audio" check. It never costs anything.
import { createServer } from "node:http";

const port = Number(process.env.FAKE_OPENAI_PORT || 4010);
// One MPEG-1 Layer III frame (128 kbit/s, 44.1 kHz, no padding) is 417 bytes and plays as 26 ms of silence.
const frame = Buffer.alloc(417);
frame.set([0xff, 0xfb, 0x90, 0x00]);

// A made-up two-chapter AO3 "entire work" page. Work 9002 is still in progress, 9003 is locked.
function ao3Page(id) {
  if (id === "9003") {
    return "<html><head><title>New Session | Archive of Our Own</title></head><body><form id='loginform'></form></body></html>";
  }
  const inProgress = id === "9002";
  const text = "The tide came in slowly over the harbor stones, and the lamp kept burning. ".repeat(
    4,
  );
  const chapter = (n) =>
    `<div class="chapter" id="chapter-${n}"><div class="chapter preface group"><h3 class="title"><a href="#">Chapter ${n}</a>: Tide ${n}</h3><div class="notes module"><h3 class="heading">Chapter Notes:</h3><blockquote class="userstuff"><p>NOTE skip me ${n}</p></blockquote></div></div><div class="userstuff module" role="article"><h3 class="landmark heading">Chapter Text</h3><p>${text}</p></div></div>`;
  return `<html><head><title>Linked Fic ${id}</title></head><body><div id="main"><div class="preface group"><h2 class="title heading">Linked Fic ${id}</h2><h3 class="byline heading"><a rel="author" href="#">e2e author</a></h3><div class="summary module"><blockquote class="userstuff"><p>A linked lighthouse story.</p></blockquote></div></div><dl class="work meta group"><dt class="rating tags">Rating:</dt><dd class="rating tags"><a class="tag" href="#">General Audiences</a></dd><dt class="stats">Stats:</dt><dd class="stats"><dl class="stats"><dt class="published">Published:</dt><dd class="published">2020-01-05</dd><dt class="words">Words:</dt><dd class="words">640</dd><dt class="chapters">Chapters:</dt><dd class="chapters">${inProgress ? "2/5" : "2/2"}</dd></dl></dd></dl><div id="chapters" class="userstuff">${chapter(1)}${chapter(2)}</div></div><a href="https://archiveofourown.org/works/${id}">w</a></body></html>`;
}

createServer((req, res) => {
  if (req.method === "POST" && req.url?.endsWith("/audio/speech")) {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const { input = "" } = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      // Over 50 bytes per character (the app's minimum), and at least a couple of seconds.
      const frames = Math.max(80, Math.ceil((input.length * 60) / frame.length));
      res.setHeader("Content-Type", "audio/mpeg");
      res.end(Buffer.concat(Array.from({ length: frames }, () => frame)));
    });
    return;
  }
  const work = req.url?.match(/^\/works\/(\d+)/);
  if (work && work[1] === "9004") {
    // What AO3's Cloudflare answers a throttled address.
    res.statusCode = 429;
    res.setHeader("Server", "cloudflare");
    return void res.end(
      "<html><head><title>Retry later</title></head><body>Retry later</body></html>",
    );
  }
  if (work) {
    res.setHeader("Content-Type", "text/html");
    return void res.end(ao3Page(work[1]));
  }
  if (req.url === "/health") return void res.end("ok");
  res.statusCode = 404;
  res.end("not found");
}).listen(port, "127.0.0.1", () => console.log(`fake OpenAI on ${port}`));
