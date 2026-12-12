"use client";

import { useRef, useState } from "react";
import { AO3_BOOKMARKLET } from "@/lib/ao3/bookmarklet";
import { addAo3, type Ao3AddOptions, type Ao3AddResult } from "@/lib/client/api";

type Props = {
  /** Browse keeps the fic off the Shelf until it is narrated; the Add screen puts it on the Shelf. */
  browse: boolean;
  skipNotes?: boolean;
  voice?: string;
  pronList?: string;
  /** Called after a work was added; `exists` means it was already in the library. */
  onDone: (id: string, title: string, existed: boolean) => void | Promise<void>;
};

/** "Paste an AO3 link" box, with a saved-page (.html) fallback for locked works or a blocked server. */
export function AddFromAo3({ browse, skipNotes, voice, pronList, onDone }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [wip, setWip] = useState<{
    req: Partial<Ao3AddOptions>;
    info: Extract<Ao3AddResult, { status: "wip" }>;
  } | null>(null);

  async function run(req: Partial<Ao3AddOptions>) {
    setError("");
    setWip(null);
    setBusy(true);
    try {
      const r = await addAo3({ browse, skipNotes, voice, pronList, ...req });
      if (r.status === "wip") {
        setWip({ req, info: r });
      } else if (r.status === "exists") {
        await onDone(r.id, r.title, true);
        setLink("");
        setPasted("");
      } else {
        await onDone(r.book.id, r.book.title, false);
        setLink("");
        setPasted("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add that work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="section ao3-box">
      <div className="eyebrow">From AO3</div>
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
          placeholder="Paste an AO3 work link"
          aria-label="AO3 work link"
          value={link}
          disabled={busy}
          onChange={(e) => setLink(e.target.value)}
        />
        <button className="btn primary" type="submit" disabled={busy || !link.trim()}>
          {busy ? "Reading…" : "Add"}
        </button>
      </form>
      <p className="muted ao3-help">
        The whole work is read from AO3 once and made into a book here. If AO3 won&apos;t let the
        server in, or the work is locked,{" "}
        <button
          type="button"
          className="linklike"
          disabled={busy}
          onClick={() => setPasteOpen((v) => !v)}
        >
          copy the page from your browser instead
        </button>{" "}
        or{" "}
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
      {pasteOpen ? (
        <div className="ao3-paste">
          <ol className="muted ao3-help">
            <li>
              Once: make a bookmark in your browser (any page), then edit its address and paste the
              code from the button below.{" "}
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
            <li>Open the work on AO3 and tap that bookmark. It copies the whole work.</li>
            <li>Paste it here and press Add page.</li>
          </ol>
          <textarea
            className="bw-input ao3-textarea"
            aria-label="Pasted AO3 page"
            placeholder="Paste the copied page here"
            value={pasted}
            disabled={busy}
            onChange={(e) => setPasted(e.target.value)}
          />
          <button
            className="btn"
            disabled={busy || pasted.trim().length < 200}
            onClick={() => void run({ html: pasted })}
          >
            {busy ? "Reading…" : "Add page"}
          </button>
        </div>
      ) : null}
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
        </p>
      ) : null}
    </div>
  );
}
