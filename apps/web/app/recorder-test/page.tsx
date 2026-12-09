"use client";

import { useEffect, useState } from "react";
import { HttpUploader, MemoryUploader, type Uploader } from "@acadia/recorder-core";
import { SessionPlayer, loadRecording, useAudioLevel, useRecorder, type LoadedRecording } from "@acadia/recorder-react";

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Upload to the server, keeping a local copy only of chunks the server accepted. */
function teeUploader(server: Uploader, local: MemoryUploader): Uploader {
  return {
    putChunk: async (chunk) => {
      await server.putChunk(chunk);
      await local.putChunk(chunk);
    },
    finish: async (manifest) => {
      await server.finish(manifest);
      await local.finish(manifest);
    },
  };
}

// Internal test page for the recorder packages. Not linked from the app.
// With `?invite=<token>` (from /admin/user-testing) recordings are uploaded to the server.
export default function RecorderTestPage() {
  const [local] = useState(() => new MemoryUploader());
  const [invite, setInvite] = useState<string | null>(null);
  const [serverId, setServerId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const rec = useRecorder({ meta: { page: "recorder-test" } });
  const level = useAudioLevel(rec.stream);

  const [count, setCount] = useState(0);
  const [note, setNote] = useState("");
  const [loaded, setLoaded] = useState<LoadedRecording | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setInvite(new URLSearchParams(window.location.search).get("invite"));
  }, []);

  const recording = rec.state === "recording" || rec.state === "paused";

  async function onStart() {
    setStartError(null);
    setLoaded(null);
    setServerId(null);
    if (!invite) {
      await rec.start({ uploader: local }).catch(() => {});
      return;
    }
    try {
      const res = await fetch("/api/recordings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ invite, startUrl: window.location.pathname, consentVersion: "recorder-test" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      const server = new HttpUploader({
        baseUrl: "/api/recordings",
        headers: () => ({ "x-upload-token": data.uploadToken }),
        compress: (chunk) => chunk.track === "dom",
      });
      setServerId(data.id);
      await rec.start({ sessionId: data.id, uploader: teeUploader(server, local) }).catch(() => {});
    } catch (e) {
      setStartError(`Could not start server recording: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function onStop() {
    const manifest = await rec.stop();
    if (!manifest) return;
    const mine = (track: string) =>
      local.chunks
        .filter((c) => c.sessionId === manifest.sessionId && c.track === track)
        .map((c) => ({ seq: c.seq, startMs: c.startMs, body: c.body }));
    try {
      setLoaded(await loadRecording({ dom: mine("dom"), audio: mine("audio") }, { startedAt: manifest.startedAt }));
      setLoadError(null);
    } catch (e) {
      setLoadError(String(e));
    }
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <main className="mx-auto max-w-3xl space-y-6 p-6">
        <div>
          <h1 className="text-xl font-semibold">Recorder test</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {invite
              ? "Server mode: recordings are uploaded and appear in /admin/user-testing."
              : "Local mode: nothing leaves the browser. Create an invite in /admin/user-testing to test uploads."}
          </p>
        </div>

        <section className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2">
            {!recording && (
              <button
                className="rounded bg-primary px-3 py-1.5 text-primary-foreground disabled:opacity-50"
                disabled={rec.starting}
                onClick={() => void onStart()}
              >
                {rec.starting ? "Waiting for mic…" : "Start"}
              </button>
            )}
            {rec.state === "recording" && (
              <button className="rounded border px-3 py-1.5" onClick={rec.pause}>Pause</button>
            )}
            {rec.state === "paused" && (
              <button className="rounded border px-3 py-1.5" onClick={rec.resume}>Resume</button>
            )}
            {recording && (
              <button className="rounded border px-3 py-1.5" onClick={() => void onStop()}>Stop</button>
            )}
            <span className="tabular-nums text-sm">{rec.state} · {fmt(rec.elapsedMs)}</span>
            <div className="h-2 w-32 overflow-hidden rounded bg-muted" aria-label="mic level">
              <div className="h-full bg-primary transition-[width] duration-75" style={{ width: `${level * 100}%` }} />
            </div>
          </div>
          {(startError || rec.error) && (
            <p className="text-sm text-destructive">{startError ?? rec.error?.message}</p>
          )}
        </section>

        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="text-sm font-medium">Interact with this while recording</h2>
          <button className="rounded border px-3 py-1.5" onClick={() => setCount((c) => c + 1)}>Clicked {count}</button>
          <input
            className="block w-full rounded border px-2 py-1"
            placeholder="Type here (masked in recording)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="rr-block rounded border border-dashed p-2 text-sm">
            <strong>Private block (rr-block).</strong> You can see this, but it is never recorded — in the
            replay below it shows as an empty box of the same size.
          </div>
        </section>

        {rec.manifest && (
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="text-sm font-medium">Result</h2>
            {serverId && (
              <p className="text-sm">
                Uploaded as{" "}
                <a className="underline" href={`/admin/user-testing/${serverId}`}>
                  {serverId}
                </a>
              </p>
            )}
            <pre className="max-h-48 overflow-auto rounded bg-muted p-2 text-xs">
              {JSON.stringify(rec.manifest, null, 2)}
            </pre>
            {loadError && <p className="text-sm text-destructive">{loadError}</p>}
            <h3 className="text-sm font-medium">Replay</h3>
            {loaded && (
              <SessionPlayer events={loaded.events} audio={loaded.audio} />
            )}
          </section>
        )}
      </main>
    </div>
  );
}
