import { expect, test } from "@playwright/test";
import { buildAo3Epub, buildEpub } from "./epub";

// One shared library for the whole file: the first test adds a fic and the rest use it.
test.describe.configure({ mode: "serial" });

let bookUrl = "";

async function bookId(): Promise<string> {
  return bookUrl.split("/book/")[1].split("/")[0];
}

test("settings: lists every narrator provider and remembers the speed", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByText("per million characters")).toHaveCount(5);
  // No Kokoro or ElevenLabs key is set in the test server, so those groups say so.
  await expect(page.getByText("Add DEEPINFRA_API_KEY in Vercel").first()).toBeVisible();
  await expect(page.getByText("Add ELEVENLABS_API_KEY in Vercel").first()).toBeVisible();

  await page.getByRole("radio", { name: "1.3×" }).click();
  await expect(page.getByRole("radio", { name: "1.3×" })).toBeChecked();
  await page.reload();
  await expect(page.getByRole("radio", { name: "1.3×" })).toBeChecked();
  await page.getByRole("radio", { name: "1×" }).click();
});

test("add a fic: upload an EPUB and land on its narrating page", async ({ page }) => {
  await page.goto("/add");
  await expect(page.getByRole("heading", { name: "Add a fic" })).toBeVisible();
  // The narrator list is filled from the server; an unavailable provider is disabled and says so.
  const narrator = page.locator("#voice");
  await expect(narrator.locator("option").first()).toBeAttached();
  await expect(narrator.locator("option", { hasText: "(needs a key)" }).first()).toBeDisabled();

  await page.getByLabel("Choose an EPUB file").setInputFiles({
    name: "e2e-fic.epub",
    mimeType: "application/epub+zip",
    buffer: await buildEpub("E2E Fic"),
  });
  await page.waitForURL(/\/book\/[a-f0-9]{16}\/narrating/);
  bookUrl = page.url();
  await expect(page.getByRole("heading", { name: "E2E Fic" })).toBeVisible();
});

test("shelf: the new fic is listed", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("E2E Fic")).toBeVisible();
});

test("narrating: change the narrator and see the chapter range", async ({ page }) => {
  await page.goto(`/book/${await bookId()}/narrating`);
  const narrator = page.locator('select[aria-label="Narrator"]');
  await expect(narrator).toBeVisible();
  await narrator.selectOption("nova");
  await expect(narrator).toHaveValue("nova");
  // It sticks on the server.
  await page.reload();
  await expect(page.locator('select[aria-label="Narrator"]')).toHaveValue("nova");
  // The per-batch voice list leaves out the fic's own voice.
  const batch = page.locator("#batch-voice");
  await expect(batch.locator('option[value="nova"]')).toHaveCount(0);
  await expect(batch.locator('option[value="ballad"]')).toHaveCount(1);
  await page.locator('select[aria-label="Narrator"]').selectOption("ballad");
});

test("queue: opens with nothing running", async ({ page }) => {
  await page.goto("/queue");
  await expect(page.getByRole("heading", { name: "Queue" })).toBeVisible();
  await expect(page.locator(".error")).toHaveCount(0);
});

test("pronunciation lists: add a list and keep it after a reload", async ({ page }) => {
  await page.goto("/pronunciations");
  await expect(page.getByLabel("Voice for the Hear buttons")).toBeVisible();
  await page.getByRole("button", { name: /new list/i }).click();
  await page.getByLabel("List name").first().fill("E2E names");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("List name").first()).toHaveValue("E2E names");
});

test("book pronunciation: the page loads", async ({ page }) => {
  await page.goto(`/book/${await bookId()}/pronunciation`);
  await expect(page.locator(".error")).toHaveCount(0);
  await expect(page.getByRole("heading").first()).toBeVisible();
});

test("player: play an unnarrated chapter through the queue, then hear it", async ({ page }) => {
  await page.goto(`/book/${await bookId()}`);
  await page.getByRole("button", { name: /^Play Chapter 1/ }).click();
  // Narrating costs money, so it asks first.
  await expect(page.getByRole("dialog", { name: "Read this chapter aloud?" })).toBeVisible();
  await page.getByRole("button", { name: "Read it aloud" }).click();
  // The fake narrator answers at once; the player then loads the audio.
  await expect(page.getByRole("button", { name: "Pause" }).first()).toBeVisible({
    timeout: 60_000,
  });
  const audio = page.locator("audio").first();
  await expect(audio).toHaveAttribute("src", /\/api\/audio\/[a-f0-9]{16}\/0$/);
  await expect
    .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime), { timeout: 20_000 })
    .toBeGreaterThan(0);

  // Pause and resume from the main button.
  await page.getByRole("button", { name: "Pause" }).first().click();
  await expect(page.getByRole("button", { name: "Play", exact: true }).first()).toBeVisible();
  // The finished chapter is now listed as narrated, and can be downloaded.
  await expect(page.getByRole("link", { name: /Download Chapter 1/ })).toBeVisible();
});

test("reader: read the narrated chapter, tap a sentence, switch to pages", async ({ page }) => {
  await page.goto(`/book/${await bookId()}`);
  // The audio-only screen is still the default.
  await expect(page.getByRole("tab", { name: "Listen" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("slider", { name: "Position" })).toBeVisible();

  await page.getByRole("tab", { name: "Read" }).click();
  await expect(page.getByText("The rain fell softly").first()).toBeVisible();
  // The EPUB was saved at upload, so it is the formatted copy, not the plain-text fallback.
  await expect(page.getByText("Shown as plain text")).toHaveCount(0);
  // Chapter 1 is narrated, so tapping a sentence lights it and starts the audio there.
  const third = page.locator('[data-s="3"]').first();
  await third.click();
  await expect(page.locator('[data-s="3"].on').first()).toBeVisible();

  await page.getByRole("button", { name: "Switch to pages" }).click();
  await expect(page.getByText(/page 1 of \d+/)).toBeVisible();
  await page.getByRole("button", { name: "Switch to scrolling" }).click();

  // Back to listening, and the choice sticks.
  await page.getByRole("tab", { name: "Listen" }).click();
  await expect(page.getByRole("slider", { name: "Position" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Listen" })).toHaveAttribute("aria-selected", "true");
});

test("player: the sleep timer cycles and the speed changes", async ({ page }) => {
  await page.goto(`/book/${await bookId()}`);
  const sleep = page.getByRole("button", { name: "Sleep timer, tap to change" });
  await sleep.click();
  await expect(sleep).toContainText("15");
  await sleep.click();
  await expect(sleep).toContainText("30");
  await page.getByRole("button", { name: /^Speed/ }).click();
  await expect(page.getByRole("button", { name: /^Speed 1\.15×/ })).toBeVisible();
});

test("player: the mini player and tabs show on other screens", async ({ page }) => {
  await page.goto(`/book/${await bookId()}`);
  await page.getByRole("link", { name: "Back to shelf" }).first().click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});

test("browse: add EPUBs, filter them, read one, then narrate it", async ({ page }) => {
  await page.goto("/browse");
  await expect(page.getByRole("heading", { name: "Browse" })).toBeVisible();

  await page.getByLabel("Choose EPUB files").setInputFiles([
    {
      name: "one.epub",
      mimeType: "application/epub+zip",
      buffer: await buildAo3Epub({
        title: "Browse Fic One",
        rating: "Mature",
        chapters: "2/2",
        words: "120,000",
        tag: "Found Family",
        summary: "A story about a lighthouse keeper.",
      }),
    },
    {
      name: "two.epub",
      mimeType: "application/epub+zip",
      buffer: await buildAo3Epub({
        title: "Browse Fic Two",
        rating: "General Audiences",
        chapters: "2/?",
        words: "9,000",
        tag: "Slow Burn",
        summary: "A story about a bus route.",
      }),
    },
  ]);
  await expect(page.getByText("Added 2 of 2.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Browse Fic One" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Browse Fic Two" })).toBeVisible();

  // Browse-only: neither is on the shelf yet.
  await page.goto("/");
  await expect(page.getByText("Browse Fic One")).toHaveCount(0);

  // Filters live in the address, so the same view comes back on reload.
  await page.goto("/browse?complete=1&min=100000");
  await expect(page.getByRole("button", { name: "Browse Fic One" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Browse Fic Two" })).toHaveCount(0);
  await page.goto("/browse?tag=Slow%20Burn");
  await expect(page.getByRole("button", { name: "Browse Fic Two" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Browse Fic One" })).toHaveCount(0);
  await page.goto("/browse?q=lighthouse");
  await expect(page.getByRole("button", { name: "Browse Fic One" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Browse Fic Two" })).toHaveCount(0);

  // The detail shows the whole summary and the chapters.
  await page.goto("/browse");
  await page.getByRole("button", { name: "Browse Fic One" }).click();
  await expect(
    page.getByRole("dialog").getByText("A story about a lighthouse keeper."),
  ).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Chapter 2: Part 2")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  // Read it: it opens in the reader, and Browse then says it is being read.
  const card = page.locator("article", { hasText: "Browse Fic One" });
  await expect(card.getByText("UNREAD")).toBeVisible();
  await card.getByRole("button", { name: "Read", exact: true }).click();
  await page.waitForURL(/\/book\/[a-f0-9]{16}\?chapter=0/);
  await expect(page.locator(".rd-body")).toContainText("The rain fell softly");
  // It is the book on its own: no player, a menu on a tap in the middle, chapters to jump to.
  await expect(page.getByRole("button", { name: "Play" })).toHaveCount(0);
  await page.locator(".bk-body").click();
  await page.getByRole("button", { name: "Text settings" }).click();
  await page.getByRole("radio", { name: /Atkinson/ }).click();
  await expect(page.locator(".bk")).toHaveAttribute("data-font", "atkinson");
  await page.getByRole("switch", { name: "Bold text" }).click();
  await expect(page.locator(".bk")).toHaveAttribute("data-bold", "1");
  await page.getByRole("radio", { name: /Calm/ }).click();
  await expect(page.locator(".bk")).toHaveAttribute("data-theme", "calm");
  await page.getByRole("button", { name: "Close" }).click({ position: { x: 10, y: 10 } });
  await page.getByRole("button", { name: "Chapters" }).click();
  await expect(page.getByRole("dialog", { name: "chapters" })).toContainText("Chapter 2: Part 2");
  await page.getByRole("button", { name: "Close" }).click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(2500);
  await page.goto("/browse");
  await expect(
    page.locator("article", { hasText: "Browse Fic One" }).getByText("READING"),
  ).toBeVisible();
  // Reading did not put it on the shelf.
  await page.goto("/");
  await expect(page.getByText("Browse Fic One")).toHaveCount(0);

  // Narrate it: it joins the shelf and opens the chapter picker.
  await page.goto("/browse");
  await page
    .locator("article", { hasText: "Browse Fic One" })
    .getByRole("button", { name: /Narrate/ })
    .click();
  await page.waitForURL(/\/book\/[a-f0-9]{16}\/narrating/);
  await page.goto("/");
  await expect(page.getByText("Browse Fic One")).toBeVisible();
});

test("AO3 link: paste a link on Browse, handle in-progress and locked works, then read a saved page", async ({
  page,
}) => {
  await page.goto("/browse");
  const box = page.getByLabel("AO3 work link");

  // A finished work: read from the link, added to Browse (not the shelf).
  await box.fill("https://archiveofourown.org/works/9001/chapters/55");
  await page.getByRole("button", { name: "let the server try the link" }).click();
  await expect(page.getByText("Added “Linked Fic 9001”.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Linked Fic 9001" })).toBeVisible();

  // The same link again: found by its AO3 number.
  await box.fill("archiveofourown.org/works/9001");
  await page.getByRole("button", { name: "let the server try the link" }).click();
  await expect(page.getByText("“Linked Fic 9001” is already in your library.")).toBeVisible();

  // A work that isn't finished asks first.
  await box.fill("archiveofourown.org/works/9002");
  await page.getByRole("button", { name: "let the server try the link" }).click();
  await expect(page.getByText("isn't finished")).toBeVisible();
  await page.getByRole("button", { name: "Add anyway" }).click();
  await expect(page.getByRole("button", { name: "Linked Fic 9002" })).toBeVisible();

  // A locked work says so and points at the saved-page route.
  await box.fill("archiveofourown.org/works/9003");
  await page.getByRole("button", { name: "let the server try the link" }).click();
  await expect(page.locator("p.error")).toContainText("logged-in AO3 members");

  // AO3 turning the server away: the error points at the browser route, and Open on AO3 is offered.
  await box.fill("archiveofourown.org/works/9004");
  await expect(page.getByRole("link", { name: "Open on AO3" })).toHaveAttribute(
    "href",
    "https://archiveofourown.org/works/9004?view_full_work=true&view_adult=true",
  );
  await page.getByRole("button", { name: "let the server try the link" }).click();
  await expect(page.locator("p.error")).toContainText("status 429");
  await expect(page.locator("p.error")).toContainText("copy the work from your browser");

  // Not an AO3 link.
  await box.fill("https://example.com/works/1");
  await page.getByRole("button", { name: "let the server try the link" }).click();
  await expect(page.locator("p.error")).toContainText("doesn't look like a link");

  // A saved page goes in as a file, and the Add screen puts it on the shelf.
  await page.goto("/add");
  await page.getByLabel("Choose a saved AO3 page").setInputFiles({
    name: "work.html",
    mimeType: "text/html",
    buffer: Buffer.from(
      `<html><head><title>Saved Fic</title></head><body><div id="main"><div class="preface group"><h2 class="title heading">Saved Fic</h2><h3 class="byline heading"><a rel="author" href="#">e2e author</a></h3></div><dl class="work meta group"><dt class="stats">Stats:</dt><dd class="stats"><dl class="stats"><dt class="chapters">Chapters:</dt><dd class="chapters">1/1</dd></dl></dd></dl><div id="chapters" class="userstuff"><div class="userstuff module" role="article"><p>${"The saved page was read in a quiet room, one slow sentence at a time. ".repeat(3)}</p></div></div></div><a href="https://archiveofourown.org/works/9100">w</a></body></html>`,
    ),
  });
  await expect(page).toHaveURL(/\/book\/[a-f0-9]{16}\/narrating/);
});

test("AO3 link: copy the page from the browser and paste it in", async ({ page }) => {
  await page.goto("/browse");
  const html = `<html><head><title>Pasted Fic</title></head><body><div id="main"><div class="preface group"><h2 class="title heading">Pasted Fic</h2><h3 class="byline heading"><a rel="author" href="#">e2e author</a></h3></div><dl class="work meta group"><dt class="stats">Stats:</dt><dd class="stats"><dl class="stats"><dt class="chapters">Chapters:</dt><dd class="chapters">1/1</dd></dl></dd></dl><div id="chapters" class="userstuff"><div class="userstuff module" role="article"><p>${"The pasted page came from the reader's own browser, one slow line at a time. ".repeat(3)}</p></div></div></div><a href="https://archiveofourown.org/works/9200">w</a></body></html>`;
  await page.getByLabel("Pasted AO3 page").fill(html);
  await page.getByRole("button", { name: "Add page" }).click();
  await expect(page.getByText("Added “Pasted Fic”.")).toBeVisible();
});
