import type { SubtitleCue } from "../domain/subtitle";
import {
  type LookupView,
  type MainMessage,
  maxLookupLength,
  type OverlayMessage,
} from "../shared/bridge";

type SessionState = Extract<MainMessage, { type: "session" }>["state"];

interface AppProps {
  cue: SubtitleCue | null;
  session: SessionState;
  lookup: LookupView;
  send(message: OverlayMessage): void;
}

export function App({ cue, session, lookup, send }: AppProps) {
  const signedIn = session === "signed-in";
  const available = !!cue && cue.text.trim().length <= maxLookupLength;
  return (
    <section aria-label="LinguaLeo demo" className="panel">
      <strong>LinguaLeo demo · offline</strong>
      <p className="note">
        Live sign-in is unavailable in this IINA version. No account is accessed
        or modified.
      </p>
      <p className="cue">{cue?.text ?? "No primary text cue."}</p>
      <div className="actions">
        <button
          type="button"
          data-clickable
          disabled={session === "signing-in"}
          onClick={() => send({ type: signedIn ? "sign-out" : "sign-in" })}
        >
          {signedIn
            ? "Sign out of demo"
            : session === "signing-in"
              ? "Signing in…"
              : "Sign in to demo"}
        </button>
        <button
          type="button"
          data-clickable
          disabled={!signedIn || !available || lookup.type === "loading"}
          onClick={() => {
            if (cue) send({ type: "lookup", cueId: cue.id });
          }}
        >
          Look up cue
        </button>
      </div>
      {cue && !available && (
        <p className="note">This cue is too long for the demo.</p>
      )}
      <div role="status" aria-live="polite">
        {lookup.type === "loading" && "Looking up…"}
        {lookup.type === "error" && lookup.message}
        {lookup.type === "result" && (
          <>
            <p>
              {lookup.expression}
              {lookup.transcription && ` · ${lookup.transcription}`}
            </p>
            {lookup.candidates.length > 0 ? (
              <ul>
                {lookup.candidates.map(({ id, text }) => (
                  <li key={id}>{text}</li>
                ))}
              </ul>
            ) : (
              <p>No demo translations. The sample cue is “how are you”.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
