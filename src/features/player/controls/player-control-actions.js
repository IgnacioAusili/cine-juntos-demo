import { dom } from "../../../core/dom.js";
import { state, logEvent } from "../../../core/state.js";
import { formatSeconds } from "../../../core/utils.js";
import {
  PLAYER_RATE_CONTROL_BURST_LIMIT,
  PLAYER_RATE_CONTROL_BURST_WINDOW_MS,
  PLAYER_RATE_CONTROL_COOLDOWN_ENABLED,
  PLAYER_RATE_CONTROL_COOLDOWN_MS,
} from "../../../core/anti-spam-config.js";
import { setInsideChatVisible } from "../../chat/index.js";
import { togglePageFullscreen } from "../fullscreen/fullscreen.js";
import { getFiniteDuration, hasMediaForPlaybackControls } from "../media/player-media.js";
import { updateSeekTooltipForValue } from "./player-seek-tooltip-view.js";
import { renderPlayerControls, showPlaybackGestureIndicator, updateSeekVisuals } from "./player-control-display.js";
import { playerRuntimeState } from "../runtime/player-runtime-state.js";
import { traceMiniPlayer } from "../mini-player/mini-player-debug.js";
import {
  getVideoMutedForControls,
  getVideoVolumeForControls,
  setVideoMutedFromControls,
  setVideoVolumeFromControls,
} from "../media/chat-audio-ducking.js";

const PLAYER_VOLUME_STORAGE_KEY = "cine-juntos-player-volume";
const COOLDOWN_REFRESH_INTERVAL_MS = 250;
const KEYBOARD_SEEK_STEP_SECONDS = 10;
const KEYBOARD_VOLUME_STEP = 0.05;
const MOBILE_PLAYER_CONTROLS_QUERY = "(max-width: 980px) and (hover: none) and (pointer: coarse)";

function isMobileCenterControlsActive() {
  return window.matchMedia(MOBILE_PLAYER_CONTROLS_QUERY).matches
    && Boolean(dom.playerCenterActions?.contains(dom.playerPlayButton));
}

export function togglePlaybackFromControls(source = "main-player") {
  const hasMedia = hasMediaForPlaybackControls();
  if (!hasMedia) {
    if (source === "mini-player") traceMiniPlayer("playback-ignored-no-media", { source });
    return;
  }

  if (source === "mini-player") {
    traceMiniPlayer("playback-toggle-request", { source });
  }

  const requestPlay = () => {
    const playPromise = dom.videoPlayer.play();
    if (source === "mini-player") {
      Promise.resolve(playPromise)
        .then(() => traceMiniPlayer("play-promise-resolved", { source }))
        .catch((error) => traceMiniPlayer("play-promise-rejected", {
          source,
          errorName: error?.name || "Error",
          errorMessage: error?.message || String(error),
        }));
    } else {
      playPromise?.catch(() => {});
    }
  };

  if (dom.videoPlayer.ended) {
    dom.videoPlayer.currentTime = 0;
    requestPlay();
    if (!isMobileCenterControlsActive()) showPlaybackGestureIndicator("pause");
  } else if (dom.videoPlayer.paused) {
    requestPlay();
    if (!isMobileCenterControlsActive()) showPlaybackGestureIndicator("pause");
  } else {
    dom.videoPlayer.pause();
    if (!isMobileCenterControlsActive()) showPlaybackGestureIndicator("play");
  }
  if (source === "mini-player") traceMiniPlayer("playback-toggle-dispatched", { source });
}

function getSyncControlCooldownState(kind) {
  const prefix = kind === "rate" ? "rateControl" : "seekControl";
  return {
    pressTimesKey: `${prefix}PressTimes`,
    untilKey: `${prefix}CooldownUntil`,
    timeoutKey: `${prefix}CooldownTimeoutId`,
  };
}

export function isSyncControlCoolingDown(kind, now = Date.now()) {
  if (!PLAYER_RATE_CONTROL_COOLDOWN_ENABLED) return false;
  const { untilKey } = getSyncControlCooldownState(kind);
  return now < Number(state.player[untilKey] || 0);
}

function getSyncControlCooldownSeconds(kind, now = Date.now()) {
  if (!PLAYER_RATE_CONTROL_COOLDOWN_ENABLED) return 0;
  const { untilKey } = getSyncControlCooldownState(kind);
  return Math.max(1, Math.ceil((Number(state.player[untilKey] || 0) - now) / 1000));
}

export function registerSyncControlPress(kind, now = Date.now()) {
  if (!PLAYER_RATE_CONTROL_COOLDOWN_ENABLED) return;
  const { pressTimesKey } = getSyncControlCooldownState(kind);
  const pressTimes = (state.player[pressTimesKey] || [])
    .filter((pressedAt) => now - pressedAt <= PLAYER_RATE_CONTROL_BURST_WINDOW_MS);
  pressTimes.push(now);
  state.player[pressTimesKey] = pressTimes;
  if (pressTimes.length >= PLAYER_RATE_CONTROL_BURST_LIMIT) {
    activateSyncControlCooldown(kind, now);
  }
}

function activateSyncControlCooldown(kind, now = Date.now()) {
  const { pressTimesKey, untilKey, timeoutKey } = getSyncControlCooldownState(kind);
  state.player[untilKey] = now + PLAYER_RATE_CONTROL_COOLDOWN_MS;
  state.player[pressTimesKey] = [];
  window.clearInterval(state.player[timeoutKey]);
  state.player[timeoutKey] = window.setInterval(() => {
    if (!isSyncControlCoolingDown(kind)) {
      state.player[untilKey] = 0;
      window.clearInterval(state.player[timeoutKey]);
      state.player[timeoutKey] = null;
    }
    syncPlayerControls();
  }, COOLDOWN_REFRESH_INTERVAL_MS);
  syncPlayerControls();
}

export function resetSyncControlCooldown(kind) {
  const { pressTimesKey, untilKey, timeoutKey } = getSyncControlCooldownState(kind);
  window.clearInterval(state.player[timeoutKey]);
  state.player[pressTimesKey] = [];
  state.player[untilKey] = 0;
  state.player[timeoutKey] = null;
}

export function handleGlobalPlayerKeydown(event) {
  if (event.defaultPrevented) return;
  if (event.repeat) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target?.closest?.(".mini-player-surface")) return;

  const key = event.key;
  if (key === "Tab") {
    event.preventDefault();
    setInsideChatVisible(!dom.playerFrame.classList.contains('u-chat-inside-open'));
    return;
  }

  if (document.querySelector("dialog[open]")) return;
  if (dom.resumeVideoPopup && dom.resumeVideoPopup.hidden === false) return;
  if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return;

  if (key === "f" || key === "F") {
    event.preventDefault();
    void togglePageFullscreen();
    return;
  }

  if (!hasMediaForPlaybackControls()) return;

  if (key === " " || key === "Spacebar") {
    event.preventDefault();
    togglePlaybackFromControls();
    return;
  }

  if (key === "m" || key === "M") {
    event.preventDefault();
    setVideoMutedFromControls(!getVideoMutedForControls());
    syncPlayerControls();
    return;
  }

  if (key === "ArrowLeft") {
    event.preventDefault();
    seekVideoBy(-KEYBOARD_SEEK_STEP_SECONDS);
    return;
  }

  if (key === "ArrowRight") {
    event.preventDefault();
    seekVideoBy(KEYBOARD_SEEK_STEP_SECONDS);
    return;
  }

  if (key === "ArrowUp") {
    event.preventDefault();
    adjustVolumeBy(KEYBOARD_VOLUME_STEP);
    return;
  }

  if (key === "ArrowDown") {
    event.preventDefault();
    adjustVolumeBy(-KEYBOARD_VOLUME_STEP);
  }
}

function isEditableTarget(element) {
  if (!(element instanceof HTMLElement)) return false;
  return Boolean(
    element.closest("input, textarea, select, [contenteditable='true']"),
  );
}

export function seekVideoBy(deltaSeconds, source = "main-player") {
  if (!hasMediaForPlaybackControls()) return;
  const duration = getFiniteDuration();
  const currentTime = Number.isFinite(dom.videoPlayer.currentTime)
    ? Math.max(0, dom.videoPlayer.currentTime)
    : 0;
  const nextTime = duration > 0
    ? Math.min(duration, Math.max(0, currentTime + deltaSeconds))
    : Math.max(0, currentTime + deltaSeconds);

  if (nextTime === currentTime) {
    if (source === "mini-player") {
      traceMiniPlayer("seek-ignored-at-boundary", { source, deltaSeconds, duration, currentTime });
    }
    return;
  }

  dom.videoPlayer.currentTime = nextTime;
  if (source === "mini-player") {
    traceMiniPlayer("seek-dispatched", { source, deltaSeconds, duration, previousTime: currentTime, targetTime: nextTime });
  }
  syncPlayerControls(true);
}

function adjustVolumeBy(delta) {
  const nextVolume = Math.min(1, Math.max(0, getVideoVolumeForControls() + delta));
  setVideoVolumeFromControls(nextVolume);
  if (nextVolume > 0) playerRuntimeState.lastAudibleVolume = nextVolume;
  if (nextVolume > 0 && getVideoMutedForControls()) {
    setVideoMutedFromControls(false);
  }
  syncPlayerControls();
}

export function readPersistedVolume() {
  try {
    const storedVolume = Number(localStorage.getItem(PLAYER_VOLUME_STORAGE_KEY));
    if (!Number.isFinite(storedVolume)) return null;
    return Math.min(1, Math.max(0, storedVolume));
  } catch {
    return null;
  }
}

export function persistVolume(volume) {
  const safeVolume = Number(volume);
  if (!Number.isFinite(safeVolume)) return;

  try {
    localStorage.setItem(
      PLAYER_VOLUME_STORAGE_KEY,
      String(Math.min(1, Math.max(0, safeVolume))),
    );
  } catch {
    // El reproductor sigue funcionando aunque el almacenamiento no esté disponible.
  }
}

export function previewSeekPosition() {
  if (!dom.playerSeekInput) return;
  const nextTime = Number(dom.playerSeekInput.value);
  updateSeekVisuals(nextTime, getFiniteDuration());
  if (dom.playerCurrentTime) {
    dom.playerCurrentTime.textContent = formatSeconds(nextTime);
  }
  updateSeekTooltipForValue(nextTime);
}

export function commitSeekPosition() {
  if (!dom.playerSeekInput) return;
  const nextTime = Number(dom.playerSeekInput.value);
  if (!Number.isFinite(nextTime)) return;
  const safeTime = Math.max(0, nextTime);
  state.player.lastKnownTime = safeTime;
  logEvent(
    "debug",
    `Seek local solicitado: input=${formatSeconds(nextTime)} safe=${formatSeconds(safeTime)} lastKnown=${formatSeconds(state.player.lastKnownTime)}.`,
  );
  dom.videoPlayer.currentTime = safeTime;
  syncPlayerControls(true);
}

export function syncPlayerControls(forceSliderSync = false) {
  return renderPlayerControls(forceSliderSync, {
    isSyncControlCoolingDown,
    getSyncControlCooldownSeconds,
    isMobileCenterControlsActive,
  });
}
