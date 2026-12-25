import {
  Fragment,
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from "react";
import {
  type SubtitleCue,
  subtitleWords,
  trimmedCueBounds
} from "../domain/subtitle";
import type {
  CandidateSave,
  CueRange,
  LookupMode,
  LookupView,
  MainMessage,
  OverlayMessage
} from "../shared/bridge";
import { positionPopup } from "./popup-position";

type SessionState = Extract<MainMessage, { type: "session" }>["state"];

interface AppProps {
  cue: SubtitleCue | null;
  replacePrimary?: boolean;
  session: SessionState;
  mode?: LookupMode;
  lookup: LookupView;
  send(message: OverlayMessage): void;
}

function nearestWord(event: PointerEvent<HTMLElement>, fallback: number) {
  let index = fallback;
  let best = Infinity;
  for (const word of event.currentTarget.querySelectorAll<HTMLElement>(
    "[data-word]"
  )) {
    for (const rect of word.getClientRects()) {
      const x = Math.max(
        rect.left - event.clientX,
        event.clientX - rect.right,
        0
      );
      const y = Math.max(
        rect.top - event.clientY,
        event.clientY - rect.bottom,
        0
      );
      const distance = x * x + y * y;

      if (distance >= best) continue;
      best = distance;
      index = Number(word.dataset.word);
    }
  }
  return index;
}

function SubtitleWords({
  cue,
  selection,
  send
}: {
  cue: SubtitleCue;
  selection?: CueRange;
  send: AppProps["send"];
}) {
  const anchor = useRef<number | undefined>(undefined);
  const gesture = useRef<{ pointer: number; from: number; hit: number } | null>(
    null
  );
  const [preview, setPreview] = useState<CueRange>();
  const words = subtitleWords(cue.text);
  const range = preview ?? selection;
  const isSelected = (start: number, end: number) =>
    range && range.start <= start && end <= range.end;

  function wordRange(from: number, to: number): CueRange | undefined {
    const first = Math.min(from, to);
    const last = Math.max(from, to);

    if (first === 0 && last === words.length - 1 && first !== last)
      return { cueId: cue.id, ...trimmedCueBounds(cue.text) };
    const start = words[first]?.start;
    const end = words[last]?.end;

    if (start !== undefined && end !== undefined)
      return { cueId: cue.id, start, end };
  }

  function select(from: number, to: number) {
    const selected = wordRange(from, to);

    if (!selected) return;
    anchor.current = from;
    send({ type: "select-expression", ...selected });
  }

  function cancelGesture() {
    gesture.current = null;
    setPreview(undefined);
  }

  function updateDragSelection(event: PointerEvent<HTMLElement>) {
    const active = gesture.current;

    if (!active || active.pointer !== event.pointerId) return;
    const hit = nearestWord(event, active.hit);

    if (active.hit === hit) return;
    active.hit = hit;
    setPreview(wordRange(active.from, hit));
  }

  function finishDragSelection(event: PointerEvent<HTMLElement>) {
    const active = gesture.current;

    if (!active || active.pointer !== event.pointerId) return;
    const hit = nearestWord(event, active.hit);
    cancelGesture();
    select(active.from, hit);
  }

  function cancelDragOnLostCapture(event: PointerEvent<HTMLElement>) {
    if (gesture.current?.pointer === event.pointerId) cancelGesture();
  }

  function startDragSelection(
    event: PointerEvent<HTMLButtonElement>,
    index: number
  ) {
    if (event.button !== 0 || gesture.current) return;
    const from = event.shiftKey ? (anchor.current ?? index) : index;
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { pointer: event.pointerId, from, hit: index };
    setPreview(wordRange(from, index));
  }

  function selectWordFromKeyboard(
    event: MouseEvent<HTMLButtonElement>,
    index: number
  ) {
    if (event.detail === 0)
      select(event.shiftKey ? (anchor.current ?? index) : index, index);
  }

  function separator(start: number, end: number) {
    if (start === end) return null;
    if (!range || range.start >= end || range.end <= start)
      return cue.text.slice(start, end);
    const selectedStart = Math.max(start, range.start);
    const selectedEnd = Math.min(end, range.end);
    return (
      <>
        {cue.text.slice(start, selectedStart)}
        <span className="selected">
          {cue.text.slice(selectedStart, selectedEnd)}
        </span>
        {cue.text.slice(selectedEnd, end)}
      </>
    );
  }

  return (
    <section
      className="cue"
      aria-label="Primary subtitles"
      onPointerMove={updateDragSelection}
      onPointerUp={finishDragSelection}
      onLostPointerCapture={cancelDragOnLostCapture}
    >
      {words.map(({ start, end }, index) => (
        <Fragment key={start}>
          {separator(words[index - 1]?.end ?? 0, start)}
          <button
            type="button"
            className={isSelected(start, end) ? "word selected" : "word"}
            data-clickable
            data-word={index}
            aria-pressed={!!isSelected(start, end)}
            onPointerDown={(event) => startDragSelection(event, index)}
            onClick={(event) => selectWordFromKeyboard(event, index)}
          >
            {cue.text.slice(start, end)}
          </button>
        </Fragment>
      ))}
      {separator(words.at(-1)?.end ?? 0, cue.text.length)}
    </section>
  );
}

function TranslationIcon({
  status,
  selected
}: {
  status: CandidateSave["state"] | undefined;
  selected: boolean;
}) {
  const path = selected
    ? "m4 8 3 3 5-6"
    : status === "unknown"
      ? "M8 4v5m0 3h.01"
      : "M3 8h10M8 3v10";
  return (
    <span className="translation-icon" aria-hidden="true">
      {status === "saving" ? (
        <span className="spinner" />
      ) : (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={path} />
        </svg>
      )}
    </span>
  );
}

function TranslationList({
  lookup,
  demo,
  signedIn,
  send
}: {
  lookup: Extract<LookupView, { type: "result" }>;
  demo: boolean;
  signedIn: boolean;
  send: AppProps["send"];
}) {
  const submitted = useRef<LookupView>(undefined);
  const [draft, setDraft] = useState(() => new Set<string>());

  if (!lookup.candidates.length)
    return (
      <p role="status">
        {demo
          ? "No demo translations. Try selecting ‘how are you’."
          : "No translations found."}
      </p>
    );

  const errors = new Set(
    lookup.candidates.flatMap(({ text, save }) =>
      save && "message" in save ? [`${text}: ${save.message}`] : []
    )
  );
  const feedback = lookup.saving
    ? "Saving translations…"
    : [...errors].join(" ") ||
      (lookup.saveUnavailable
        ? "Set a destination word-set ID in plugin Preferences to save."
        : "");
  const saveDisabled = !signedIn || !!lookup.saveUnavailable || !!lookup.saving;
  const pending = lookup.candidates.filter(
    ({ text, save }) => draft.has(text) && (!save || save.state === "rejected")
  );
  const submitDisabled = saveDisabled || pending.length === 0;

  function toggle(text: string) {
    if (submitted.current === lookup) return;
    setDraft((previous) => {
      const next = new Set(previous);
      if (!next.delete(text)) next.add(text);
      return next;
    });
  }

  function submit() {
    if (submitDisabled || submitted.current === lookup) return;
    submitted.current = lookup;
    send({
      type: "save-translations",
      lookupId: lookup.lookupId,
      candidateIds: pending.map(({ id }) => id)
    });
  }

  function renderTranslation({
    id,
    text,
    save
  }: (typeof lookup.candidates)[number]) {
    const status = save?.state;
    const saved = status === "saved";
    const uncertain = status === "unknown";
    const selected = saved || (!uncertain && draft.has(text));
    const savedLabel = demo ? "Demo saved" : "Saved to LinguaLeo";
    const title =
      save && "message" in save ? save.message : saved ? savedLabel : undefined;

    return (
      <li key={id}>
        <button
          type="button"
          data-clickable
          className="translation-row"
          data-state={status}
          aria-pressed={selected}
          disabled={saveDisabled || saved || uncertain}
          title={title}
          onClick={() => toggle(text)}
        >
          {text}
          <TranslationIcon status={status} selected={selected} />
        </button>
        {saved && (
          <span className="screen-reader" role="status">
            {savedLabel}: {text}
          </span>
        )}
      </li>
    );
  }

  return (
    <div className="translation-results">
      {/* biome-ignore lint/a11y/noRedundantRoles: WebKit drops list semantics with list-style: none. */}
      <ul className="translations" role="list">
        {lookup.candidates.map(renderTranslation)}
      </ul>
      <button
        type="button"
        data-clickable
        className="save-selected"
        aria-disabled={submitDisabled}
        onClick={submit}
      >
        Save selected
      </button>
      <p className="save-feedback" role="status">
        {feedback}
      </p>
    </div>
  );
}

function AccountControl({
  demo,
  session,
  send
}: Pick<AppProps, "session" | "send"> & { demo: boolean }) {
  return (
    <div className="account">
      <button
        type="button"
        data-clickable
        title={
          demo
            ? "Offline demo. No account is accessed or modified."
            : "Plugin sign-out does not clear IINA’s native cookies."
        }
        onClick={() =>
          send({ type: session === "signed-out" ? "sign-in" : "sign-out" })
        }
      >
        {session === "signed-in"
          ? demo
            ? "Sign out of demo"
            : "Sign out of plugin"
          : session === "signing-in"
            ? "Cancel sign-in"
            : demo
              ? "Sign in to demo"
              : "Sign in to LinguaLeo"}
      </button>
    </div>
  );
}

function popupAnchor(root: HTMLElement, width: number, subtitleFloor: number) {
  const subtitle = root.querySelector(".cue");
  const words = subtitle?.querySelectorAll(".word.selected");
  const first = words?.[0];
  const last = words?.[words.length - 1];

  if (first && last) {
    const range = document.createRange();
    range.setStartBefore(first);
    range.setEndAfter(last);
    return range.getBoundingClientRect();
  }
  return (
    subtitle?.getBoundingClientRect() ?? {
      left: width / 2,
      right: width / 2,
      top: subtitleFloor,
      bottom: subtitleFloor
    }
  );
}

export function App({
  cue,
  replacePrimary = false,
  session,
  mode = "demo",
  lookup,
  send
}: AppProps) {
  const demo = mode === "demo";
  const popupOpen = lookup.type !== "idle";
  const selection =
    popupOpen && lookup.selection?.cueId === cue?.id
      ? lookup.selection
      : undefined;
  const overlay = useRef<HTMLElement>(null);
  const panel = useRef<HTMLElement>(null);
  const hoverPoint = useRef<{ x: number; y: number } | null>(null);

  function trackHover(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== "mouse") return;
    const wasHovered = hoverPoint.current !== null;
    hoverPoint.current = { x: event.clientX, y: event.clientY };
    if (!wasHovered) send({ type: "hover", inside: true });
  }

  const endHover = useCallback(() => {
    if (!hoverPoint.current) return;
    hoverPoint.current = null;
    send({ type: "hover", inside: false });
  }, [send]);

  useEffect(() => {
    window.addEventListener("blur", endHover);
    return () => window.removeEventListener("blur", endHover);
  }, [endHover]);

  useEffect(() => {
    if (!popupOpen) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      overlay.current
        ?.querySelector<HTMLButtonElement>(".word.selected")
        ?.focus({ preventScroll: true });
      send({ type: "close-lookup" });
    }
    function onOutside(event: globalThis.PointerEvent) {
      if (
        event.target instanceof Element &&
        !event.target.closest(".panel, .cue, .account")
      )
        send({ type: "close-lookup" });
    }
    document.addEventListener("keydown", onEscape);
    document.addEventListener("pointerdown", onOutside);
    return () => {
      document.removeEventListener("keydown", onEscape);
      document.removeEventListener("pointerdown", onOutside);
    };
  }, [popupOpen, send]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Re-measure rendered text after a cue or popup update.
  useLayoutEffect(() => {
    const popup = panel.current;
    const root = overlay.current;

    if (!popup || !root) return;
    const place = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      // IINA does not expose the secondary subtitle's actual bounds.
      const subtitleFloor = height * (replacePrimary ? 0.88 : 0.76);
      const subtitleCeiling = height * 0.14;
      const anchor = popupAnchor(root, width, subtitleFloor);
      const list = popup.querySelector(".translations");
      const scroll = list?.scrollTop ?? 0;
      popup.style.maxHeight = "none";
      const { left, top, maxHeight } = positionPopup(
        anchor,
        { width, height, subtitleFloor, subtitleCeiling },
        popup.getBoundingClientRect()
      );
      Object.assign(popup.style, {
        left: `${left}px`,
        top: `${top}px`,
        maxHeight: `${maxHeight}px`
      });
      if (list) list.scrollTop = scroll;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [cue, lookup, replacePrimary]);

  // WebKit need not send a leave event when the hovered cue or popup is removed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: Recheck after content or positioning changes.
  useLayoutEffect(() => {
    const point = hoverPoint.current;

    if (
      point &&
      !overlay.current?.contains(document.elementFromPoint(point.x, point.y))
    )
      endHover();
  }, [cue, lookup, replacePrimary, endHover]);

  return (
    <section
      ref={overlay}
      aria-label="LinguaLeo"
      className={replacePrimary ? "overlay" : "overlay keep-native"}
      onPointerEnter={trackHover}
      onPointerMove={trackHover}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") endHover();
      }}
    >
      <AccountControl demo={demo} session={session} send={send} />
      {cue && (
        <SubtitleWords
          key={cue.id}
          cue={cue}
          selection={selection}
          send={send}
        />
      )}
      {popupOpen && (
        <section ref={panel} className="panel" aria-label="Translation popup">
          <header className="panel-header">
            <h2
              className={
                lookup.selection && !selection
                  ? "displaced-selection"
                  : undefined
              }
            >
              {lookup.expression ?? "LinguaLeo"}
            </h2>
            {lookup.type === "result" && lookup.transcription && (
              <p className="transcription">{lookup.transcription}</p>
            )}
            <button
              type="button"
              data-clickable
              className="close-translation"
              aria-label="Close translation"
              onClick={(event) => {
                if (event.detail === 0)
                  overlay.current
                    ?.querySelector<HTMLButtonElement>(".word.selected")
                    ?.focus({ preventScroll: true });
                send({ type: "close-lookup" });
              }}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="m4 4 8 8m0-8-8 8" />
              </svg>
            </button>
          </header>
          <div className="panel-content">
            {lookup.type === "loading" && (
              <p role="status">Looking up “{lookup.expression}”…</p>
            )}
            {lookup.type === "error" && <p role="status">{lookup.message}</p>}
            {lookup.type === "result" && (
              <TranslationList
                key={lookup.lookupId}
                lookup={lookup}
                demo={demo}
                signedIn={session === "signed-in"}
                send={send}
              />
            )}
          </div>
        </section>
      )}
    </section>
  );
}
