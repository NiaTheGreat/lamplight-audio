"use client";

import { useRef, useState } from "react";
import { AO3_BOOKMARKLET } from "@/lib/ao3/bookmarklet";
import { parseAo3Url } from "@/lib/ao3/url";
import { addAo3, ApiError, type Ao3AddOptions, type Ao3AddResult } from "@/lib/client/api";

type Props = {
  /** Browse keeps the fic off the Shelf until it is narrated; the Add screen puts it on the Shelf. */
  browse: boolean;
  skipNotes?: boolean;
  voice?: string;
  pronList?: string;
  /** Called after a work was added; `exists` means it was already in the library. */
  onDone: (id: string, title: string, existed: boolean) => void | Promise<void>;
};

/**
 * Adding an AO3 work. AO3's Cloudflare often refuses the server (a 429 to Vercel's shared
 * addresses), so the main way in is the reader's own browser: open the work, tap a bookmark that
 * copies the page, paste it here. Trying the link from the server is the secondary way.
 */
export function AddFromAo3({ browse, skipNotes, voice, pronList, onDone }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [pasted, setPasted] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [refused, setRefused] = useState(false);
  const [wip, setWip] = useState<{
    req: Partial<Ao3AddOptions>;
    info: Extract<Ao3AddResult, { status: "wip" }>;
  } | null>(null);

  const workId = parseAo3Url(link);
  const openUrl = workId
    ? `https://archiveofourown.org/works/${workId}?view_full_work=true&view_adult=true`
    : null;

  async function run(req: Partial<Ao3AddOptions>) {
    setError("");
    setRefused(false);
    setWip(null);
    setBusy(true);
    try {
      const r = await addAo3({ browse, skipNotes, voice, pronList, ...req });
      if (r.status === "wip") {
        setWip({ req, info: r });
      } else {
        if (r.status === "exists") await onDone(r.id, r.title, true);
        else await onDone(r.book.id, r.book.title, false);
        setLink("");
        setPasted("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add that work.");
      // AO3 turning the server away isn't something to retry: point at the browser route.
      if (err instanceof ApiError && (err.kind === "rate-limited" || err.kind === "blocked")) {
        setRefused(true);
        pasteRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
        pasteRef.current?.focus({ preventScroll: true });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="section ao3-box">
      <div className="eyebrow">From AO3</div>
      <p className="muted ao3-help" style={{ marginTop: 8 }}>
        AO3 often turns the server away, so the sure way is to copy the work from your own browser.
      </p>

      <ol className="muted ao3-help ao3-steps">
        <li>
          Once: make a bookmark of any page in your browser, edit it, and paste this code as its
          address.{" "}
          <button
            type="button"
            className="linklike"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(AO3_BOOKMARKLET)
                .then(() => setCopied(true))
                .catch(() => setError("Couldn't copy. Allow clipboard access and try again."));
            }}
          >
            {copied ? "Copied the bookmark code" : "Copy the bookmark code"}
          </button>
        </li>
        <li>
          Open the work on AO3 (paste its link below to get a button for that), then run the
          bookmark from your browser&apos;s <strong>Bookmarks list</strong>. Typing it in the
          address bar doesn&apos;t work: Safari says &ldquo;JavaScript is not allowed to be used
          this way.&rdquo;
        </li>
        <li>It copies the whole work. Paste it here and press Add page.</li>
      </ol>

      <form
        className="ao3-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim() && !busy) void run({ link });
        }}
      >
        <input
          className="bw-input"
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="AO3 work link"
          aria-label="AO3 work link"
          value={link}
          disabled={busy}
          onChange={(e) => setLink(e.target.value)}
        />
        {openUrl ? (
          <a className="btn" href={openUrl} target="_blank" rel="noreferrer">
            Open on AO3
          </a>
        ) : null}
      </form>

      <div className="ao3-paste">
        <textarea
          ref={pasteRef}
          className="bw-input ao3-textarea"
          aria-label="Pasted AO3 page"
          placeholder="Paste the copied page here"
          value={pasted}
          disabled={busy}
          onChange={(e) => setPasted(e.target.value)}
        />
        <button
          className={`btn ${refused || pasted.trim().length >= 200 ? "primary" : ""}`}
          disabled={busy || pasted.trim().length < 200}
          onClick={() => void run({ html: pasted })}
        >
          {busy ? "Reading…" : "Add page"}
        </button>
      </div>

      <p className="muted ao3-help">
        Or{" "}
        <button
          type="button"
          className="linklike"
          disabled={busy || !link.trim()}
          onClick={() => void run({ link })}
        >
          let the server try the link
        </button>{" "}
        (it often can&apos;t), or{" "}
        <button
          type="button"
          className="linklike"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          add a saved page
        </button>
        .
      </p>
      <input
        ref={fileRef}
        type="file"
        accept=".html,.htm,text/html"
        hidden
        aria-label="Choose a saved AO3 page"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void run({ file });
        }}
      />
      {wip ? (
        <div className="banner" role="status">
          <div className="grow">
            <strong>{wip.info.title}</strong> isn&apos;t finished
            {wip.info.chaptersPosted
              ? ` (${wip.info.chaptersPosted} of ${wip.info.chaptersTotal ?? "?"} chapters so far)`
              : ""}
            . Chapters posted later won&apos;t be here until you add it again.
          </div>
          <button
            className="btn"
            disabled={busy}
            onClick={() => void run({ ...wip.req, allowWip: true })}
          >
            Add anyway
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
          {refused
            ? " Use the steps above: copy the work from your browser and paste it here."
            : ""}
        </p>
      ) : null}
    </div>
  );
}
