"use client";

import { useRef, useState } from "react";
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
      } else {
        await onDone(r.book.id, r.book.title, false);
        setLink("");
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
        The whole work is read from AO3 once and made into a book here. For a locked work, or if AO3
        won&apos;t let the server in,{" "}
        <button
          type="button"
          className="linklike"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          add a saved page instead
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
        </p>
      ) : null}
    </div>
  );
}
