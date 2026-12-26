import {
  type ChangeEvent,
  type SubmitEvent,
  useCallback,
  useEffect,
  useRef
} from "react";

import {
  checkIconPath,
  crossIconPath,
  TranslationIcon
} from "./TranslationIcon";

interface CustomTranslationProps {
  visible: boolean;
  draft: string | undefined;
  invalid: boolean;
  feedbackId: string | undefined;
  busy: boolean;
  saveDisabled: boolean;
  submitDisabled: boolean;
  onDraftChange(draft: string | undefined): void;
  onSubmit(): void;
}

function focusInput(input: HTMLInputElement | null) {
  input?.focus();
}

export function CustomTranslation({
  visible,
  draft,
  invalid,
  feedbackId,
  busy,
  saveDisabled,
  submitDisabled,
  onDraftChange,
  onSubmit
}: CustomTranslationProps) {
  const restoreAddFocus = useRef(false);
  const editing = draft !== undefined;

  const cancelEditing = useCallback(() => {
    if (busy) return;
    restoreAddFocus.current = true;
    onDraftChange(undefined);
  }, [busy, onDraftChange]);

  useEffect(() => {
    if (!editing) return;
    function cancelFromKeyboard(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.stopPropagation();
      event.preventDefault();
      cancelEditing();
    }
    document.addEventListener("keydown", cancelFromKeyboard, true);
    return () =>
      document.removeEventListener("keydown", cancelFromKeyboard, true);
  }, [editing, cancelEditing]);

  function focusAddRow(button: HTMLButtonElement | null) {
    if (!button || !restoreAddFocus.current) return;
    restoreAddFocus.current = false;
    button.focus();
  }

  function startEditing() {
    onDraftChange("");
  }

  function changeDraft(event: ChangeEvent<HTMLInputElement>) {
    onDraftChange(event.currentTarget.value);
  }

  function submitDraft(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  if (!visible) return null;
  return (
    <div className="custom-translation">
      {editing ? (
        <form
          className="translation-row"
          data-state="editing"
          onSubmit={submitDraft}
        >
          <input
            ref={focusInput}
            name="translation"
            aria-label="Custom translation"
            aria-invalid={invalid || undefined}
            aria-describedby={feedbackId}
            data-clickable
            value={draft}
            readOnly={saveDisabled}
            onChange={changeDraft}
          />
          <div className="custom-translation-actions">
            <button
              type="submit"
              data-clickable
              aria-label="Save"
              title="Save translation"
              disabled={submitDisabled}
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
              onClick={cancelEditing}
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
          onClick={startEditing}
        >
          <span className="translation-copy">Add own translation</span>
          {!saveDisabled && <TranslationIcon />}
        </button>
      )}
    </div>
  );
}
