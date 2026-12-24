import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { App } from "../../src/overlay/App";

const cue = {
  id: "1",
  text: "<b>How are you?</b>\nDon’t give up.",
  trackRole: "primary" as const,
};

test("renders cue text literally and keeps lookup unavailable until demo sign-in", () => {
  const html = renderToStaticMarkup(
    <App
      cue={cue}
      session="signed-out"
      lookup={{ type: "idle" }}
      send={vi.fn()}
    />,
  );
  expect(html).toContain("&lt;b&gt;How are you?&lt;/b&gt;\nDon’t give up.");
  expect(html).toContain('disabled="">Look up cue</button>');
  expect(html).toContain("No account is accessed or modified.");
});

test.each([
  [{ type: "loading" } as const, "Looking up…"],
  [
    { type: "error", message: "Demo lookup failed." } as const,
    "Demo lookup failed.",
  ],
  [
    { type: "result", expression: "How are you?", candidates: [] } as const,
    "No demo translations.",
  ],
  [
    {
      type: "result",
      expression: "How are you?",
      candidates: [{ id: "1", text: "Как дела?" }],
    } as const,
    "Как дела?",
  ],
])(
  "renders the read-only lookup feedback in an accessible status region",
  (lookup, text) => {
    const html = renderToStaticMarkup(
      <App cue={cue} session="signed-in" lookup={lookup} send={vi.fn()} />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain(text);
    expect(html).not.toContain("Add to LinguaLeo");
  },
);
