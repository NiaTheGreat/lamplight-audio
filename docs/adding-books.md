# Adding books

## Uploading

Choose an EPUB on the **Add** screen, or drop one on the upload box. The file is parsed into chapters and the book appears in your library.

EPUB files are the normal way in. AO3 works can also be added from a link, see below.

## From an AO3 link

**From AO3** (on the Add screen and on Browse) adds a work. AO3 often refuses the server, so copying the page from your own browser is the main route (below); the server can also try a pasted link. Work links, chapter links and links with `?view_adult=true` all work; any other address, a series link, or another site is refused without being fetched.

- **One page per link.** The server loads the work's "entire work" page once (`/works/<id>?view_full_work=true&view_adult=true`, which gives every chapter and skips the adult-content notice) from `archiveofourown.org` only. A chapter link adds the whole work; narrate just the range you want afterwards. A page loaded in the last two minutes is reused instead of asked for again.
- **Made into an EPUB.** The page is read (title, author, tags, stats, summary, each chapter with its notes) and written as an EPUB shaped like AO3's own downloads, then added exactly like an uploaded file: same note skipping, details, reader copy, narrator and pronunciation choices. Chapter notes and end notes are marked as notes, so they are skipped when **Skip notes** is on.
- **Already added?** A work is matched by its AO3 number (the same number AO3's EPUB downloads carry), so a link to a work you already have says so and opens it without asking AO3.
- **Not finished?** A work still in progress shows a warning and is added only when you press **Add anyway**. Chapters posted later are not picked up; there is no refresh yet.
- **Browse or Shelf.** From Browse the fic is added to Browse only; from the Add screen it goes to the Shelf. Narrating still shows the price first and waits for you.
- **Copy the page from your own browser (the sure way).** AO3's Cloudflare often answers the server with a 429 (it throttles shared hosting addresses), and locked works need a login the server doesn't have. Your own browser is trusted, so that is the main route, shown at the top of **From AO3**. Once, make a bookmark in your browser (any page), edit it, and paste into its address the code from **Copy the bookmark code**. Then paste the work's link in the box (an **Open on AO3** button appears that opens the whole work), and **run the bookmark from your browser's Bookmarks list** while you are on the work. Typing the bookmark into the address bar does not work: Safari says "JavaScript is not allowed to be used this way." The bookmark loads the entire-work page the way your browser (and your AO3 login, if any) sees it and copies it; nothing is sent anywhere. Paste it into the box and press **Add page**. If the browser blocks the copy, the bookmark shows the text in a box at the top of the page to copy by hand. A pasted page goes through exactly the same reader as a link; very large works may exceed the host's roughly 4.5 MB request limit.
- **Let the server try the link.** The link box can also have the server load the work itself (**let the server try the link**). It sometimes works, but when AO3 answers 429 or blocks it the screen says so and moves you to the paste box.
- **Saved page.** The same thing from a file: save the page as HTML (use **Entire Work**) and choose it with **add a saved page**. A page that holds only some of the work's chapters is refused with a message. Saved pages over about 4 MB cannot be sent.
- **Limits.** Series links and bulk adding are not supported. AO3 may serve the server a challenge page or slow it down; then you get a plain message that ends with what AO3 answered (for example `status 429, server cloudflare`), the same line is logged on the host as `[ao3] work …`, and you can copy the page from your browser instead. Lamplight does not log in to AO3 or store any AO3 account details.

## Browse or Shelf

There are two ways in. **Add EPUBs** in [Browse](browse.md) takes many files at once and keeps them in the library only (free, readable, not narrated, not on the Shelf). **Add a fic** on the Shelf adds one fic straight to the Shelf and lets you pick its narrator and pronunciation list first.

## Large files

Hosts such as Vercel limit request bodies to about 4.5 MB. EPUBs over about 4 MB are therefore uploaded by the browser straight to cloud storage using a signed URL, then parsed on the server and the temporary file deleted. This needs a CORS rule on the storage bucket, see [Deployment](deployment.md). Small files work without it.

## What is skipped

With **Skip notes and summaries** on (the default), these are removed before narration:

- summaries and notes at the start of a book or chapter
- end notes
- front and back matter such as cover, table of contents and copyright pages

Turn the toggle off to have everything read. How detection works, and its limits, is described in [EPUB parsing](epub-parsing.md).

Each chapter's title is read aloud at the start of the chapter.

## Narrator and pronunciation list

When you add a book you choose its narrator (see [Narrators and voices](narrators.md)) and which [pronunciation list](pronunciations.md) to copy into it. The default narrator for new books is set in **Settings**.

## Re-uploading

Re-uploading an EPUB clears the saved audio locations for that book. Audio is cached under hashes of the text and settings, so chapters whose text and voice are unchanged are not paid for again.
