export interface Player {
  isPaused(): boolean;
  pause(): void;
  resume(): void;
  isPrimaryVisible(): boolean;
  setPrimaryVisible(value: boolean): void;
}

export function createPlaybackInteraction(player: Player) {
  const pauseReasons = new Set<"lookup" | "hover">();
  let primaryHiddenByPlugin = false;
  let visibilityOverridden = false;

  function primaryVisibilityChanged() {
    if (primaryHiddenByPlugin && player.isPrimaryVisible()) {
      primaryHiddenByPlugin = false;
      visibilityOverridden = true;
    } else if (visibilityOverridden && !player.isPrimaryVisible()) {
      visibilityOverridden = false;
    }
  }

  function pauseFor(reason: "lookup" | "hover") {
    if (!player.isPaused()) {
      pauseReasons.clear();
      player.pause();
      if (!player.isPaused()) return;
    } else if (!pauseReasons.size) return;
    pauseReasons.add(reason);
  }

  function releasePause(reason: "lookup" | "hover") {
    if (pauseReasons.delete(reason) && !pauseReasons.size && player.isPaused())
      player.resume();
  }

  return {
    beginLookup: () => pauseFor("lookup"),
    closeLookup: () => releasePause("lookup"),
    setHovered(inside: boolean) {
      if (inside) pauseFor("hover");
      else releasePause("hover");
    },
    invalidateLookupPause: () => pauseReasons.delete("lookup"),
    invalidatePause: () => pauseReasons.clear(),
    // shortcut: a repeated no-op pause is unobservable until IINA exposes the user's playback command.
    pauseChanged(value?: unknown) {
      if (value === false || value === 0 || !player.isPaused())
        pauseReasons.clear();
    },
    primaryVisibilityChanged,
    canRender() {
      primaryVisibilityChanged();
      return (
        !visibilityOverridden &&
        (primaryHiddenByPlugin || player.isPrimaryVisible())
      );
    },
    cueRendered() {
      primaryVisibilityChanged();
      if (visibilityOverridden || !player.isPrimaryVisible()) return;
      player.setPrimaryVisible(false);
      primaryHiddenByPlugin = !player.isPrimaryVisible();
    },
    hideOwnedPrimary() {
      primaryVisibilityChanged();
      if (!primaryHiddenByPlugin) return false;
      // Native subtitles are already hidden; stop replacing them without changing mpv.
      primaryHiddenByPlugin = false;
      return true;
    },
    restorePrimary() {
      primaryVisibilityChanged();
      if (!primaryHiddenByPlugin) return;
      primaryHiddenByPlugin = false;
      player.setPrimaryVisible(true);
    },
    resetVisibilityOverride() {
      visibilityOverridden = false;
    }
  };
}
