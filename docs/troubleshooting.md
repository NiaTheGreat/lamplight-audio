# Troubleshooting

**"That doesn't look like an EPUB."** The file must end in `.epub`. Other formats are not supported.

**An AO3 link won't add.** The message says why. Every message ends with what AO3 answered, for example "(AO3 said: status 429, server cloudflare.)", and the host's logs have a matching `[ao3] work <id>` line. "Only visible to logged-in members": the work is locked, so copy the page from your browser (see [Adding books](adding-books.md#from-an-ao3-link)); run the bookmark from the browser's Bookmarks list, not the address bar. "Asked to slow down", "asked to prove it's a person", "couldn't reach AO3" or an error status: AO3 is slowing or blocking the server's address. A 429 may clear after a few minutes; if it keeps happening, copy the page from your browser instead. "N of M chapters": the saved page had only some chapters; open **Entire Work** and save again. "Doesn't look like a link to an AO3 work": series, user and other-site links are not accepted.

**Large EPUBs fail with a message about CORS.** Add the CORS rule from [Deployment](deployment.md) to your R2 bucket. Files under about 4 MB do not need it.

**Notes or summaries are being read aloud.** Check that **Skip notes and summaries** was on when the book was added. If it was, the EPUB's structure may not be recognised: see [EPUB parsing](epub-parsing.md) for how to report or fix it.

**A name is mispronounced.** Add a line in the book's [pronunciations](pronunciations.md), try it with **Hear**, then [re-read](rereading.md) the chapter.

**Narration stopped partway ("stalled").** A hop of the background worker was lost. Press **Resume where it stopped**. On Vercel, make sure Deployment Protection is off for the production domain.

**Narration refused: budget reached.** The monthly spend limit was hit. Raise the monthly limit in Settings (or `MONTHLY_BUDGET_USD`) or wait for the next month.

**A chapter takes a long time the first time.** Long chapters are narrated chunk by chunk. If the time budget runs out the player retries and resumes where it stopped. Replays are instant.

**Playback won't seek on iPhone.** The audio route supports Range requests, which iOS needs. If you proxy the app, make sure the proxy forwards Range headers.

**A chapter shows as failed.** The reason is shown on the chapter. Common causes are a missing or wrong provider key, a provider outage, or the monthly budget. Fix that and press play again to retry. Chunks already narrated are kept.

**"The operation was aborted due to timeout."** The provider took over 75 seconds to answer. Lamplight retries (for up to about 3 minutes per piece of text). If it never answers, the job stops with nothing spent and the narrating screen offers the same two choices as for a busy provider: try again, or use OpenAI for the remaining chapters. Pieces already narrated are kept.

**"DeepInfra is busy right now."** DeepInfra answered "Model busy, retry later" through every automatic retry. Nothing was spent. Open the book's narrating screen and press **Try DeepInfra again**, or choose **Use OpenAI for these chapters**. See [Background narration](background-narration.md#when-the-narrator-is-busy).

**Can't log in over plain http (Docker).** Browsers drop Secure cookies on http. The supplied `docker-compose.yml` sets `COOKIE_SECURE: "false"` for that. Once you reach the app over https, remove it.

**Lock-screen controls or Add to Home Screen are missing (Docker).** They need HTTPS. Use Tailscale Serve or a Cloudflare Tunnel; see the README.

**Is the container up (Docker)?** `GET /health` returns `{"ok":true}` without a login.

**Locked out of login.** After 5 wrong passwords an address is locked out for 15 minutes.

**A kept chapter won't play offline.** The phone may have cleared it (iPhone Safari does this when space is low, mostly for sites not added to the Home Screen). Keep it again while online. The service worker only runs on the deployed (production) app, over https.
