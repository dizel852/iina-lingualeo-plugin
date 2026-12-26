import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { App } from "../../src/overlay/App";
import {
  decodeMainMessage,
  encodeMainMessage,
  type LookupView
} from "../../src/shared/bridge";

const cue = {
  id: "1",
  text: "<b>How are you?</b>\nDon’t give up.",
  trackRole: "primary" as const
};
const selection = { cueId: "1", start: 3, end: 14 };
const result = {
  type: "result",
  expression: "How are you",
  context: cue.text,
  lookupId: 2,
  selection
} as const;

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
  expect(html).toContain("<span>How</span></button>");
  expect(html).toContain("<span>Don’t</span></button>");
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

test.each(["bɛst", "[bɛst]", " [bɛst] "])(
  "renders transcription %s with one pair of square brackets",
  (transcription) => {
    const html = render({
      ...result,
      expression: "best",
      transcription,
      candidates: []
    });
    expect(html).toContain(">[bɛst]</p>");
  }
);

test("translation rows are the only save actions, with feedback and a popup-wide lock", () => {
  const lookup = {
    ...result,
    candidates: [
      { id: "0", text: "Как дела?" },
      { id: "1", text: "Как поживаете?", save: { state: "saved" } }
    ]
  } as const;
  const html = render(lookup);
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

test("disables vocabulary members with the saved style and preserves uncertain feedback", () => {
  const lookup = {
    ...result,
    candidates: [
      { id: "0", text: "Как дела?", inVocabulary: true },
      { id: "1", text: "Как вы?" },
      {
        id: "2",
        text: "Как поживаете?",
        inVocabulary: true,
        save: { state: "saved" }
      },
      {
        id: "3",
        text: "Как жизнь?",
        inVocabulary: true,
        save: { state: "unknown", message: "Check your vocabulary." }
      }
    ]
  } as const;
  const html = render(lookup);
  expect(html).toContain(
    'data-state="saved" disabled="" aria-label="Как дела? — In vocabulary">Как дела?<span class="translation-icon"'
  );
  expect(html).toContain('aria-label="Save translation: Как вы?">Как вы?');
  expect(html).not.toContain(">In vocabulary<");
  expect(html.match(/d="m4 8 3 3 5-6"/g)).toHaveLength(2);
  expect(html).toContain('d="M8 4v5m0 3h.01"');
  expect(html).toContain(
    'data-state="saved" disabled="" aria-label="Как поживаете? — Saved to LinguaLeo — In vocabulary"'
  );
  expect(html).toContain(
    'data-state="unknown" disabled="" aria-label="Как жизнь? — In vocabulary" title="Check your vocabulary."'
  );
  expect(render({ ...lookup, completedCandidateId: "2" })).toContain(
    'role="status">Saved to LinguaLeo: Как поживаете?'
  );
  const unknown = render({ ...lookup, completedCandidateId: "3" });
  expect(unknown).toContain('role="status">Как жизнь?: Check your vocabulary.');
  expect(unknown).toContain(
    'data-state="saved" disabled="" aria-label="Как дела? — In vocabulary"'
  );
});

test("lookup bridge accepts only true or absent row vocabulary membership", () => {
  const row = { id: "0", text: "Как дела?" };
  const message = {
    type: "lookup",
    state: {
      ...result,
      candidates: [row, { ...row, id: "1", inVocabulary: true }]
    }
  } as const;
  expect(decodeMainMessage(encodeMainMessage(message))).toEqual(message);
  for (const inVocabulary of [false, "true", null, 1]) {
    const invalid = {
      ...message,
      state: { ...message.state, candidates: [{ ...row, inVocabulary }] }
    };
    expect(
      decodeMainMessage({
        encoded: encodeURIComponent(JSON.stringify(invalid))
      })
    ).toBeUndefined();
  }
});
