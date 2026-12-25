import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { App } from "../../src/overlay/App";
import type { LookupView } from "../../src/shared/bridge";

const cue = {
  id: "1",
  text: "<b>How are you?</b>\nDon’t give up.",
  trackRole: "primary" as const
};
const selection = { cueId: "1", start: 3, end: 14 };

function render(lookup: LookupView) {
  return renderToStaticMarkup(
    <App cue={cue} session="signed-in" lookup={lookup} send={vi.fn()} />
  );
}

test("renders literal punctuation and accessible word buttons, not HTML", () => {
  const html = render({ type: "idle" });
  expect(html).toContain("&lt;");
  expect(html).not.toContain("<b>");
  expect(html).toContain('data-word="4" aria-pressed="false"');
  expect(html).toContain(">How</button>");
  expect(html).toContain(">Don’t</button>");
  expect(html).not.toContain('class="word selected"');
});

test.each([
  ["signed-out", "Sign in to LinguaLeo"],
  ["signed-in", "Sign out of plugin"],
  ["signing-in", "Cancel sign-in"]
] as const)("renders the account action for %s", (session, label) => {
  const html = renderToStaticMarkup(
    <App
      cue={null}
      session={session}
      lookup={{ type: "idle" }}
      send={vi.fn()}
    />
  );
  expect(html).toContain(`>${label}</button>`);
});

test("loading highlights the selected words and both intervening spaces", () => {
  const html = render({
    type: "loading",
    expression: "How are you",
    selection
  });
  expect(html.match(/class="word selected"/g)).toHaveLength(3);
  expect(html.match(/class="selected"> <\/span>/g)).toHaveLength(2);
  expect(html).toContain('role="status"');
  expect(html).toContain('aria-label="Close translation"');
});

test("translation rows are the only save actions, with feedback and a popup-wide lock", () => {
  const lookup = {
    type: "result",
    expression: "How are you",
    context: cue.text,
    lookupId: 2,
    transcription: "haʊ ɑː juː",
    selection,
    candidates: [
      { id: "0", text: "Как дела?" },
      { id: "1", text: "Как поживаете?", save: { state: "saved" } }
    ]
  } as const;
  const html = render(lookup);
  expect(html).toContain('class="transcription">haʊ ɑː juː');
  expect(html).toContain('aria-label="Save translation: Как дела?">Как дела?');
  expect(html).toContain(
    'data-state="saved" disabled="" aria-label="Как поживаете? — Saved to LinguaLeo">Как поживаете?'
  );
  expect(html).not.toContain("Save selected");
  for (const state of [
    { saveUnavailable: true },
    { completedCandidateId: "1" },
    { saving: true }
  ] as const) {
    expect(render({ ...lookup, ...state })).toContain(
      'class="translation-row" disabled="">Как дела?'
    );
  }
  const empty = render({ ...lookup, candidates: [], saveUnavailable: true });
  expect(empty).toContain("No translations found.");
  expect(empty).toContain("Set a destination word-set ID");
  const completed = render({
    ...lookup,
    completedCandidateId: "1",
    candidates: [
      {
        id: "0",
        text: "Как дела?",
        save: { state: "rejected", message: "Rejected earlier." }
      },
      lookup.candidates[1],
      { id: "2", text: "Как вы?", save: { state: "saved" } }
    ]
  });
  expect(completed).toContain(
    'role="status">Saved to LinguaLeo: Как поживаете?'
  );
  expect(completed).not.toContain('role="status">Как дела?: Rejected earlier.');
  expect(render({ ...lookup, saving: true })).toContain(
    'role="status">Saving translation…'
  );
  expect(
    render({
      ...lookup,
      candidates: [
        {
          id: "0",
          text: "Как дела?",
          save: { state: "unknown", message: "Check your vocabulary." }
        }
      ]
    })
  ).toContain('role="status">Как дела?: Check your vocabulary.');
});
