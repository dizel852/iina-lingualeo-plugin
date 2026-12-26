import {
  type ChangeEvent,
  Fragment,
  type MouseEvent,
  type PointerEvent,
  type SubmitEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from "react";

import {
  type SubtitleCue,
  subtitleWords,
  trimmedCueBounds
} from "../domain/subtitle";
import {
  type CandidateSave,
  type CueRange,
  canSaveCandidate,
  customTranslationId,
  hasSuggestedTranslation,
  type LookupView,
  maxCustomTranslationLength,
  type OverlayMessage,
  type SessionState
} from "../shared/bridge";
import { PronunciationButton } from "./PronunciationButton";
import { positionPopup } from "./popup-position";

interface AppProps {
  cue: SubtitleCue | null;
  replacePrimary?: boolean;
  session: SessionState;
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
            <span>{cue.text.slice(start, end)}</span>
          </button>
        </Fragment>
      ))}
      {separator(words.at(-1)?.end ?? 0, cue.text.length)}
    </section>
  );
}

const checkIconPath = "m4 8 3 3 5-6";
const crossIconPath = "m4 4 8 8m0-8-8 8";

function TranslationIcon({ status }: { status?: CandidateSave["state"] }) {
  const path =
    status === "saved"
      ? checkIconPath
      : status === "unknown"
        ? "M8 4v5m0 3h.01"
        : "M3 8h10M8 3v10";
  return (
    <span className="translation-icon" aria-hidden="true">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={path} />
      </svg>
    </span>
  );
}

function translationLabel(
  text: string,
  status: CandidateSave["state"] | undefined,
  disabled: boolean,
  membership: string | undefined
) {
  const label =
    status === "saved"
      ? `${text} — Saved to LinguaLeo`
      : disabled
        ? undefined
        : `Save translation: ${text}`;

  return membership ? `${label ?? text} — ${membership}` : label;
}

function sourceExpressionRanges(example: string, expression: string) {
  const expressionWords = subtitleWords(expression);
  const firstWord = expressionWords[0];
  const lastWord = expressionWords.at(-1);
  const ranges: { start: number; end: number }[] = [];

  if (!firstWord || !lastWord) return ranges;
  const words = subtitleWords(example);
  const starts = new Set(words.map(({ start }) => start));
  const ends = new Set(words.map(({ end }) => end));
  const literal = expression.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A zero-width match also finds overlapping occurrences, such as “no no no”.
  const matches = example.matchAll(new RegExp(`(?=${literal})`, "giu"));

  for (const { index } of matches) {
    if (!starts.has(index + firstWord.start) || !ends.has(index + lastWord.end))
      continue;
    const end = index + expression.length;
    const previous = ranges.at(-1);

    if (previous && index < previous.end) previous.end = end;
    else ranges.push({ start: index, end });
  }
  return ranges;
}

function highlightSourceExpression(example: string, expression: string) {
  const parts = [];
  let previousEnd = 0;

  for (const { start, end } of sourceExpressionRanges(example, expression)) {
    parts.push(
      example.slice(previousEnd, start),
      <mark key={start}>{example.slice(start, end)}</mark>
    );
    previousEnd = end;
  }
  return [...parts, example.slice(previousEnd)];
}

type LookupResultView = Extract<LookupView, { type: "result" }>;

function TranslationRow({
  candidate: { id, text, usageExample, inVocabulary, save },
  expression,
  saveDisabled,
  saveTranslation
}: {
  candidate: LookupResultView["candidates"][number];
  expression: string;
  saveDisabled: boolean;
  saveTranslation(id: string): void;
}) {
  const exampleId = useId();
  const status = save?.state;
  const appearance = inVocabulary && status !== "unknown" ? "saved" : status;
  const disabled = saveDisabled || !canSaveCandidate(save, inVocabulary);
  const showIcon =
    !disabled || appearance === "saved" || appearance === "unknown";
  const title = save && "message" in save ? save.message : undefined;
  const membership = inVocabulary ? "In vocabulary" : undefined;
  const example = usageExample?.trim() ? usageExample : undefined;
  const label = translationLabel(text, status, disabled, membership) ?? text;

  return (
    <li>
      <button
        type="button"
        data-clickable
        className="translation-row"
        data-state={appearance}
        disabled={disabled}
        aria-label={label}
        aria-describedby={example ? exampleId : undefined}
        title={title}
        onClick={() => saveTranslation(id)}
      >
        <span className="translation-copy">
          {text}
          {example ? (
            <span className="usage-example" id={exampleId}>
              {highlightSourceExpression(example, expression)}
            </span>
          ) : null}
        </span>
        {showIcon && <TranslationIcon status={appearance} />}
      </button>
    </li>
  );
}

function focusCustomInput(input: HTMLInputElement | null) {
  input?.focus();
}

function TranslationList({
  lookup,
  signedIn,
  send
}: {
  lookup: LookupResultView;
  signedIn: boolean;
  send: AppProps["send"];
}) {
  const [submitted, setSubmitted] = useState<LookupView>();
  const restoreAddFocus = useRef(false);
  const [draft, setDraft] = useState<string>();
  const [duplicate, setDuplicate] = useState(false);
  const customFinished = lookup.completedCandidateId === customTranslationId;
  const editing = draft !== undefined && !lookup.completedCandidateId;
  const text = draft?.trim();
  const attemptedCustom = lookup.candidates.find(
    (row) => row.id === customTranslationId && row.text === text
  );
  const customBlocked = !canSaveCandidate(attemptedCustom?.save, undefined);
  const tooLong = (text?.length ?? 0) > maxCustomTranslationLength;
  const busy = submitted === lookup || !!lookup.saving;
  const feedbackId = useId();

  function customFeedback() {
    if (!editing) return;
    if (duplicate) return "That translation is already in the list.";
    if (tooLong)
      return `Use ${maxCustomTranslationLength} characters or fewer.`;
    if (attemptedCustom?.save?.state === "saved")
      return `Previously saved to LinguaLeo: ${attemptedCustom.text}`;
  }

  function saveErrors() {
    const errors = new Set<string>();
    for (const row of lookup.candidates) {
      if (row.id === customTranslationId && (!editing || text !== row.text))
        continue;
      if (row.save && "message" in row.save)
        errors.add(`${row.text}: ${row.save.message}`);
    }
    return [...errors].join(" ");
  }

  function saveFeedback() {
    if (lookup.saveUnavailable)
      return "Set a destination word-set ID in plugin Preferences to save.";
    if (busy) return "Saving translation…";
    const completed = lookup.candidates.find(
      ({ id }) => id === lookup.completedCandidateId
    );

    if (completed?.save?.state === "saved")
      return `Saved to LinguaLeo: ${completed.text}`;
    if (completed?.save?.state === "unknown")
      return `${completed.text}: ${completed.save.message}`;
    return customFeedback() ?? saveErrors();
  }

  const feedback = saveFeedback();
  const saveDisabled =
    !signedIn ||
    !!lookup.saveUnavailable ||
    busy ||
    !!lookup.completedCandidateId;

  function submitTranslation(
    message: Extract<
      OverlayMessage,
      { type: "save-translation" | "save-custom-translation" }
    >
  ) {
    if (saveDisabled) return;
    setSubmitted(lookup);
    send(message);
  }

  function saveTranslation(candidateId: string) {
    submitTranslation({
      type: "save-translation",
      lookupId: lookup.lookupId,
      candidateId
    });
  }

  function startCustomTranslation() {
    setDraft("");
  }

  function confirmCustomTranslation(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text || saveDisabled || customBlocked || tooLong) return;
    if (hasSuggestedTranslation(lookup.candidates, text)) {
      setDuplicate(true);
      return;
    }
    submitTranslation({
      type: "save-custom-translation",
      lookupId: lookup.lookupId,
      text
    });
  }

  const cancelCustomTranslation = useCallback(() => {
    if (busy) return;
    restoreAddFocus.current = true;
    setDuplicate(false);
    setDraft(undefined);
  }, [busy]);

  useEffect(() => {
    if (!editing) return;
    function cancelFromKeyboard(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.stopPropagation();
      event.preventDefault();
      cancelCustomTranslation();
    }
    document.addEventListener("keydown", cancelFromKeyboard, true);
    return () =>
      document.removeEventListener("keydown", cancelFromKeyboard, true);
  }, [editing, cancelCustomTranslation]);

  function focusAddRow(button: HTMLButtonElement | null) {
    if (!button || !restoreAddFocus.current) return;
    restoreAddFocus.current = false;
    button.focus();
  }

  function updateCustomDraft(event: ChangeEvent<HTMLInputElement>) {
    setDraft(event.currentTarget.value);
    setDuplicate(false);
  }

  return (
    <div className="translation-results">
      {/* biome-ignore lint/a11y/noRedundantRoles: WebKit drops list semantics with list-style: none. */}
      <ul className="translations" role="list">
        {lookup.candidates.map((candidate) =>
          candidate.id !== customTranslationId || customFinished ? (
            <TranslationRow
              key={candidate.id}
              candidate={candidate}
              expression={lookup.expression}
              saveDisabled={saveDisabled}
              saveTranslation={saveTranslation}
            />
          ) : null
        )}
        {!customFinished && (editing || signedIn) && (
          <li>
            {editing ? (
              <form
                className="translation-row"
                data-state="editing"
                onSubmit={confirmCustomTranslation}
              >
                <input
                  ref={focusCustomInput}
                  name="translation"
                  aria-label="Custom translation"
                  aria-invalid={duplicate || tooLong || undefined}
                  aria-describedby={feedback ? feedbackId : undefined}
                  data-clickable
                  value={draft}
                  readOnly={saveDisabled}
                  onChange={updateCustomDraft}
                />
                <div className="custom-translation-actions">
                  <button
                    type="submit"
                    data-clickable
                    aria-label="Save"
                    title="Save translation"
                    disabled={!text || saveDisabled || customBlocked || tooLong}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d={checkIconPath} />
                    </svg>
                  </button>
                  <button
                    type="button"
                    data-clickable
                    aria-label="Cancel"
                    title="Cancel"
                    disabled={busy}
                    onClick={cancelCustomTranslation}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d={crossIconPath} />
                    </svg>
                  </button>
                </div>
              </form>
            ) : (
              <button
                ref={focusAddRow}
                type="button"
                data-clickable
                className="translation-row"
                data-state="empty"
                disabled={saveDisabled}
                onClick={startCustomTranslation}
              >
                <span className="translation-copy">Add own translation</span>
                <TranslationIcon />
              </button>
            )}
          </li>
        )}
      </ul>
      <p id={feedbackId} className="save-feedback" role="status">
        {feedback}
      </p>
    </div>
  );
}

function LookupSignIn({
  lookup,
  session,
  send
}: Pick<AppProps, "session" | "send"> & {
  lookup: Extract<LookupView, { type: "sign-in-required" }>;
}) {
  const signingIn = session === "signing-in";

  function requestSignIn() {
    if (!signingIn) send({ ...lookup.selection, type: "sign-in" });
  }

  return (
    <>
      <p role="status">{signingIn ? "Signing in…" : lookup.message}</p>
      <button
        type="button"
        className="lookup-sign-in"
        data-clickable
        aria-disabled={signingIn}
        onClick={requestSignIn}
      >
        Sign in to translate
      </button>
    </>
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

function placeLookupPopup(
  root: HTMLElement,
  popup: HTMLElement,
  replacePrimary: boolean
) {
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
}

function formatTranscription(transcription: string | undefined) {
  const text = transcription?.trim();

  if (!text) return;
  return text.startsWith("[") && text.endsWith("]") ? text : `[${text}]`;
}

function LookupHeader({
  lookup,
  displacedSelection,
  onClose
}: {
  lookup: Exclude<LookupView, { type: "idle" }>;
  displacedSelection: boolean;
  onClose: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const transcription =
    lookup.type === "result"
      ? formatTranscription(lookup.transcription)
      : undefined;
  const pronunciation =
    lookup.type === "result" && lookup.pronunciationUrl ? (
      <PronunciationButton
        key={lookup.lookupId}
        url={lookup.pronunciationUrl}
      />
    ) : null;

  return (
    <header className="panel-header">
      <div className="lookup-title">
        <h2 className={displacedSelection ? "displaced-selection" : undefined}>
          {lookup.expression ?? "LinguaLeo"}
        </h2>
        {!transcription && pronunciation}
      </div>
      {transcription && (
        <p className="transcription">
          {transcription}
          {pronunciation}
        </p>
      )}
      <button
        type="button"
        data-clickable
        className="close-translation"
        aria-label="Close translation"
        onClick={onClose}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={crossIconPath} />
        </svg>
      </button>
    </header>
  );
}

export function App({
  cue,
  replacePrimary = false,
  session,
  lookup,
  send
}: AppProps) {
  const popupOpen = lookup.type !== "idle";
  const selection =
    popupOpen && lookup.selection?.cueId === cue?.id
      ? lookup.selection
      : undefined;
  const overlay = useRef<HTMLElement>(null);
  const panel = useRef<HTMLElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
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

  const closeLookupFromKeyboard = useCallback(() => {
    overlay.current
      ?.querySelector<HTMLButtonElement>(".word.selected")
      ?.focus({ preventScroll: true });
    send({ type: "close-lookup" });
  }, [send]);

  function handleCloseClick(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0) closeLookupFromKeyboard();
    else send({ type: "close-lookup" });
  }

  useEffect(() => {
    if (!popupOpen) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      closeLookupFromKeyboard();
    }
    function dismissFromBackdrop(event: globalThis.MouseEvent) {
      if (event.target !== backdrop.current) return;
      endHover();
      send({ type: "close-lookup" });
    }
    document.addEventListener("keydown", onEscape);
    document.addEventListener("click", dismissFromBackdrop);
    return () => {
      document.removeEventListener("keydown", onEscape);
      document.removeEventListener("click", dismissFromBackdrop);
    };
  }, [popupOpen, closeLookupFromKeyboard, endHover, send]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Re-measure rendered text after a cue or popup update.
  useLayoutEffect(() => {
    const popup = panel.current;
    const root = overlay.current;

    if (!popup || !root) return;
    const place = () => placeLookupPopup(root, popup, replacePrimary);
    const header = popup.querySelector(".panel-header");
    const observer = new ResizeObserver(place);

    if (header) observer.observe(header);
    place();
    window.addEventListener("resize", place);
    return function stopPlacingPopup() {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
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
    <>
      {popupOpen && (
        <div
          ref={backdrop}
          className="lookup-backdrop"
          data-clickable
          aria-hidden="true"
        />
      )}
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
            <LookupHeader
              lookup={lookup}
              displacedSelection={!!lookup.selection && !selection}
              onClose={handleCloseClick}
            />
            <div className="panel-content">
              {lookup.type === "loading" && (
                <p role="status">Looking up “{lookup.expression}”…</p>
              )}
              {lookup.type === "error" && <p role="status">{lookup.message}</p>}
              {lookup.type === "sign-in-required" &&
                session !== "signed-in" && (
                  <LookupSignIn lookup={lookup} session={session} send={send} />
                )}
              {lookup.type === "result" && (
                <TranslationList
                  key={lookup.lookupId}
                  lookup={lookup}
                  signedIn={session === "signed-in"}
                  send={send}
                />
              )}
            </div>
          </section>
        )}
      </section>
    </>
  );
}
