import type { CandidateSave } from "@/shared/bridge";

export const checkIconPath = "m4 8 3 3 5-6";
export const crossIconPath = "m4 4 8 8m0-8-8 8";

export function TranslationIcon({
  status
}: {
  status?: CandidateSave["state"];
}) {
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
