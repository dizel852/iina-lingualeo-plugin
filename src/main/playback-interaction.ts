interface Player {
  isPaused(): boolean;
  pause(): void;
  resume(): void;
  isPrimaryVisible(): boolean;
  setPrimaryVisible(value: boolean): void;
}

export function createPlaybackInteraction(player: Player) {
  let ownsPause = false;
  let ownsVisibility = false;
  let visibilityOverridden = false;

  function primaryVisibilityChanged() {
    if (ownsVisibility && player.isPrimaryVisible()) {
      ownsVisibility = false;
      visibilityOverridden = true;
    } else if (visibilityOverridden && !player.isPrimaryVisible()) {
      visibilityOverridden = false;
    }
  }

  return {
    beginLookup() {
      if (player.isPaused()) return;
      player.pause();
      ownsPause = player.isPaused();
    },
    closeLookup() {
      const resume = ownsPause && player.isPaused();
      ownsPause = false;
      if (resume) player.resume();
    },
    invalidatePause() {
      ownsPause = false;
    },
    // shortcut: a repeated no-op pause is unobservable until IINA exposes the user's playback command.
    pauseChanged(value?: unknown) {
      if (value === false || value === 0 || !player.isPaused())
        ownsPause = false;
    },
    primaryVisibilityChanged,
    canRender() {
      primaryVisibilityChanged();
      return (
        !visibilityOverridden && (ownsVisibility || player.isPrimaryVisible())
      );
    },
    cueRendered() {
      primaryVisibilityChanged();
      if (visibilityOverridden || !player.isPrimaryVisible()) return;
      player.setPrimaryVisible(false);
      ownsVisibility = !player.isPrimaryVisible();
    },
    hideOwnedPrimary() {
      primaryVisibilityChanged();
      if (!ownsVisibility) return false;
      // Native subtitles are already hidden; stop replacing them without changing mpv.
      ownsVisibility = false;
      return true;
    },
    restorePrimary() {
      primaryVisibilityChanged();
      if (!ownsVisibility) return;
      ownsVisibility = false;
      player.setPrimaryVisible(true);
    },
    resetVisibilityOverride() {
      visibilityOverridden = false;
    },
  };
}
