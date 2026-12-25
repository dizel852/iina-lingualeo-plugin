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
  ["demo", "signed-out", "Sign in to demo"],
  ["demo", "signed-in", "Sign out of demo"],
  ["live", "signed-out", "Sign in to LinguaLeo"],
  ["live", "signed-in", "Sign out of plugin"],
  ["live", "signing-in", "Cancel sign-in"]
] as const)(
  "renders the account action for %s / %s",
  (mode, session, label) => {
    const html = renderToStaticMarkup(
      <App
        cue={null}
        mode={mode}
        session={session}
        lookup={{ type: "idle" }}
        send={vi.fn()}
      />
    );
    expect(html).toContain(`>${label}</button>`);
  }
);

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

test("renders full-row translation toggles and a separate save action", () => {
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
  expect(render(lookup)).toContain('class="transcription">haʊ ɑː juː');
  expect(render(lookup)).toContain(
    'class="translation-row" aria-pressed="false">Как дела?'
  );
  expect(render(lookup)).toContain(
    'aria-pressed="true" disabled="" title="Demo saved">Как поживаете?'
  );
  expect(render(lookup)).toContain('aria-disabled="true">Save selected');
  const lookupOnly = render({ ...lookup, saveUnavailable: true });
  expect(lookupOnly).toContain(
    'class="translation-row" aria-pressed="false">Как дела?'
  );
  expect(lookupOnly).toContain('aria-disabled="true">Save selected');
  expect(
    render({
      ...lookup,
      saving: true,
      candidates: [{ id: "0", text: "Как дела?", save: { state: "saving" } }]
    })
  ).toContain('role="status">Saving translations…');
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
