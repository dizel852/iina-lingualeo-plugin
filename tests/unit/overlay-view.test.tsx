import { renderToStaticMarkup } from "react-dom/server";

import { expect, test, vi } from "vitest";

import { parseLookup } from "@/lingualeo/contracts";
import { App } from "@/overlay/App";
import {
  decodeMainMessage,
  encodeMainMessage,
  type LookupView,
  type SessionState
} from "@/shared/bridge";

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

function render(lookup: LookupView, session: SessionState = "signed-in") {
  return renderToStaticMarkup(
    <App cue={cue} session={session} lookup={lookup} send={vi.fn()} />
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

test.each(["signed-out", "signed-in", "signing-in"] as const)(
  "the idle overlay has no account action while %s",
  (session) => {
    expect(render({ type: "idle" }, session)).not.toMatch(/sign in|sign out/i);
  }
);

test("offers sign-in in the lookup popup and shows progress while pending", () => {
  const lookup = {
    type: "sign-in-required",
    expression: "How are you",
    selection,
    message: "Check your sign-in and try again."
  } as const;
  const html = render(lookup, "signed-out");

  expect(html).toContain('aria-label="Translation popup"');
  expect(html).toContain('role="status">Check your sign-in and try again.');
  expect(html).toContain(">Sign in to translate</button>");
  const pending = render(lookup, "signing-in");

  expect(pending).toContain('role="status">Signing in…');
  expect(pending).toMatch(/aria-disabled="true"[^>]*>Sign in to translate/);
  expect(
    render({ type: "error", message: "Lookup failed." }, "signed-out")
  ).not.toContain("Sign in to translate");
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

test("exposes an IINA-clickable backdrop only while the lookup is open", () => {
  expect(render({ ...result, candidates: [] })).toContain(
    'class="lookup-backdrop" data-clickable="true" aria-hidden="true"'
  );
  expect(render({ type: "idle" })).not.toContain("lookup-backdrop");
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

test("places the speaker after phonetics or after a phrase without transcription", () => {
  const lookup = {
    ...result,
    candidates: [],
    pronunciationUrl: "https://audiocdn.lingualeo.com/v2/2/how-are-you.mp3"
  } as const;
  const withoutTranscription = render(lookup);
  const withTranscription = render({ ...lookup, transcription: "haʊ" });

  expect(withoutTranscription).toMatch(
    /How are you<\/h2><button[^>]+aria-label="Play pronunciation"/
  );
  expect(withTranscription).toMatch(
    /\[haʊ\]<button[^>]+aria-label="Play pronunciation"/
  );
  expect(withoutTranscription).not.toContain(lookup.pronunciationUrl);
  expect(render({ ...result, candidates: [] })).not.toContain(
    "Play pronunciation"
  );
});

test("shows pronunciation for a CDN filename with equals signs", () => {
  const { pronunciationUrl, transcription } = parseLookup({
    status: "ok",
    transcription: "mɪs",
    sound_url: "https://audiocdn.lingualeo.com/v2/2/bWlzcw==abb84e0d.mp3"
  });
  const message = decodeMainMessage(
    encodeMainMessage({
      type: "lookup",
      state: {
        ...result,
        expression: "miss",
        candidates: [],
        pronunciationUrl,
        transcription
      }
    })
  );

  if (message?.type !== "lookup") throw new Error("Expected a lookup message");
  expect(render(message.state)).toMatch(
    /\[mɪs\]<button[^>]+aria-label="Play pronunciation"/
  );
});

test("lookup bridge rejects pronunciation URLs outside the audio CDN", () => {
  const message = {
    type: "lookup",
    state: {
      ...result,
      candidates: [],
      pronunciationUrl: "https://audiocdn.lingualeo.com/v2/2/phrase.mp3"
    }
  } as const;
  expect(decodeMainMessage(encodeMainMessage(message))).toEqual(message);
  expect(
    decodeMainMessage(
      encodeMainMessage({
        ...message,
        state: {
          ...message.state,
          pronunciationUrl: "https://example.com/phrase.mp3"
        }
      })
    )
  ).toBeUndefined();
});

test("translation rows are the only save actions, with feedback and a popup-wide lock", () => {
  const lookup = {
    ...result,
    candidates: [
      { id: "0", text: "Как дела?" },
      { id: "1", text: "Как поживаете?", save: { state: "saved" } }
    ]
  } as const;
  const html = render(lookup);
  expect(html).toContain('aria-label="Save translation: Как дела?"');
  expect(html).toContain(
    'data-state="saved" disabled="" aria-label="Как поживаете? — Saved to LinguaLeo"'
  );
  expect(html).not.toContain("Save selected");
  for (const state of [
    { saveUnavailable: true },
    { completedCandidateId: "1" },
    { saving: true }
  ] as const) {
    expect(render({ ...lookup, ...state })).toContain(
      'class="translation-row" disabled="" aria-label="Как дела?"'
    );
  }
  const empty = render({ ...lookup, candidates: [], saveUnavailable: true });
  expect(empty).toContain(
    'disabled=""><span class="translation-copy">Add own translation</span></button>'
  );
  expect(empty).toContain("Settings → Advanced");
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
    'class="visually-hidden" role="status">Saved to LinguaLeo: Как поживаете?'
  );
  expect(completed).not.toContain('role="status">Как дела?: Rejected earlier.');
  expect(
    render({
      ...lookup,
      candidates: [
        {
          id: "0",
          text: "Как дела?",
          save: { state: "rejected", message: "Save rejected." }
        }
      ]
    })
  ).toContain('class="save-feedback" role="status">Как дела?: Save rejected.');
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

test("offers the custom action below, not inside, the suggestions list", () => {
  const html = render({
    ...result,
    candidates: [{ id: "0", text: "Как дела?", inVocabulary: true }]
  });
  expect(html).toMatch(/Как дела\?.*<\/ul>.*Add own translation/);
  expect(html).toMatch(/role="status"><\/p>.*Add own translation/);
  expect(render({ ...result, candidates: [] })).toMatch(
    /<ul[^>]*><\/ul>.*Add own translation/
  );
  expect(render({ type: "error", message: "Lookup failed." })).not.toContain(
    "Add own translation"
  );
  expect(render({ ...result, candidates: [] }, "signed-out")).not.toContain(
    "Add own translation"
  );
});

test("a confirmed custom translation replaces the add action with a saved row", () => {
  const html = render({
    ...result,
    candidates: [{ id: "custom", text: "Как дела?", save: { state: "saved" } }],
    completedCandidateId: "custom"
  });
  expect(html).not.toContain("Add own translation");
  expect(html).toContain('data-state="saved" disabled=""');
  expect(html).toContain(
    'class="visually-hidden" role="status">Saved to LinguaLeo: Как дела?'
  );
});

test("shows usage examples inside their rows and highlights whole source matches", () => {
  const html = render({
    ...result,
    candidates: [
      {
        id: "0",
        text: "Как дела?",
        usageExample: "<b>HOW ARE YOU</b>? how are you, how are yours?"
      },
      { id: "1", text: "Как вы?", usageExample: "No exact match here." },
      { id: "2", text: "Как жизнь?", usageExample: "" },
      { id: "3", text: "Как поживаете?", usageExample: " \n " },
      { id: "4", text: "Как ты?" }
    ]
  });
  expect(html.match(/class="usage-example"/g)).toHaveLength(2);
  const row = html.match(
    /<button[^>]*aria-label="Save translation: Как дела\?".*?<\/button>/s
  )?.[0];

  expect(row).toMatch(
    /aria-describedby="([^"]+)".*?class="usage-example" id="\1"/s
  );
  expect(row).toContain(
    "&lt;b&gt;<mark>HOW ARE YOU</mark>&lt;/b&gt;? <mark>how are you</mark>, how are yours?</span>"
  );
  expect(html).toContain(">No exact match here.</span>");
  expect(html.match(/<mark>/g)).toHaveLength(2);
});

test.each([
  [
    "run",
    "Run, running, brunch, run’s, ‘run’, and _run.",
    ["Run", "run", "run"]
  ],
  ["a+b", "A+B, aaab, and a+b.", ["A+B", "a+b"]],
  ["I know—", "I know—let me explain.", ["I know—"]],
  ["no no", "No no no!", ["No no no"]]
])(
  "matches %s literally at word boundaries",
  (expression, usageExample, highlights) => {
    const html = render({
      ...result,
      expression,
      candidates: [{ id: "0", text: "translation", usageExample }]
    });
    expect(
      Array.from(html.matchAll(/<mark>(.*?)<\/mark>/g), ([, match]) => match)
    ).toEqual(highlights);
  }
);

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
    'data-state="saved" disabled="" aria-label="Как дела? — In vocabulary"'
  );
  expect(html).toContain('aria-label="Save translation: Как вы?"');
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
    'class="visually-hidden" role="status">Saved to LinguaLeo: Как поживаете?'
  );
  const unknown = render({ ...lookup, completedCandidateId: "3" });
  expect(unknown).toContain(
    'class="save-feedback" role="status">Как жизнь?: Check your vocabulary.'
  );
  expect(unknown).toContain(
    'data-state="saved" disabled="" aria-label="Как дела? — In vocabulary"'
  );
});

test("renders and describes four popularity dots only on rows with vote data", () => {
  const html = render({
    ...result,
    completedCandidateId: "custom",
    candidates: [
      {
        id: "0",
        text: "Popular",
        usageExample: "An example.",
        popularityDots: 3
      },
      { id: "1", text: "No votes", inVocabulary: true, popularityDots: 0 },
      { id: "2", text: "No vote data" },
      { id: "custom", text: "My translation", save: { state: "saved" } }
    ]
  });
  const indicators = html.matchAll(
    /class="translation-popularity" aria-hidden="true">((?:<span[^>]*><\/span>)*)<\/span>/g
  );

  expect(
    Array.from(indicators, ([, dots]) => dots?.match(/<span/g)?.length)
  ).toEqual([4, 4]);
  expect(html.match(/data-active="true"/g)).toHaveLength(3);
  expect(html).toMatch(
    /aria-describedby="([^" ]+) ([^" ]+)"[^>]*>.*?id="\1">An example\.<\/span>.*?id="\2"[^>]*>Relative community popularity: 3 of 4 for this lookup/
  );
  expect(html).toContain(
    "Relative community popularity: 0 of 4 for this lookup"
  );
  expect(render({ ...result, candidates: [] })).not.toContain(
    "translation-popularity"
  );
});

test("lookup bridge rejects out-of-range popularity and popularity on a custom row", () => {
  const row = { id: "0", text: "Как дела?" };
  const message = {
    type: "lookup",
    state: { ...result, candidates: [{ ...row, popularityDots: 0 }] }
  } as const;
  expect(decodeMainMessage(encodeMainMessage(message))).toEqual(message);

  for (const invalidRow of [
    ...[-1, 5, 2.5, "2", null].map((popularityDots) => ({
      ...row,
      popularityDots
    })),
    { ...row, id: "custom", popularityDots: 4 }
  ]) {
    const invalid = {
      ...message,
      state: { ...message.state, candidates: [invalidRow] }
    };
    expect(
      decodeMainMessage({
        encoded: encodeURIComponent(JSON.stringify(invalid))
      })
    ).toBeUndefined();
  }
});

test("lookup bridge validates optional usage examples as strings", () => {
  const message = {
    type: "lookup",
    state: {
      ...result,
      candidates: [{ id: "0", text: "Как дела?", usageExample: "How are you?" }]
    }
  } as const;
  expect(decodeMainMessage(encodeMainMessage(message))).toEqual(message);
  expect(
    decodeMainMessage({
      encoded: encodeURIComponent(
        JSON.stringify({
          ...message,
          state: {
            ...message.state,
            candidates: [{ ...message.state.candidates[0], usageExample: 123 }]
          }
        })
      )
    })
  ).toBeUndefined();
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
