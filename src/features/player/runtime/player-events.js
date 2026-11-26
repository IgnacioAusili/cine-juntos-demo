import { dom } from "../../../core/dom.js";
import { state, logEvent } from "../../../core/state.js";
import { formatSeconds } from "../../../core/utils.js";
import { shouldToggleMuteFromVolumeButton } from "../controls/player-volume-layout.js";
import { configurePlayerMedia, handleManualLoadRequest, setVideoStatus, announceVideoActivity, announceVideoLoadCompletion } from "../media/player-video-source.js";
import { hasLoadedMediaSource, hasMediaForPlaybackControls, getFiniteDuration, rememberPlaybackPosition, clearSlowLoadPromptTracking, schedulePlaybackErrorConfirmation, clearPlaybackErrorTracking, persistPlaybackPosition, prepareVideoFingerprintAndPrompt, updateLoadButtonState } from "../media/player-media.js";
import { attemptPlaybackRecovery, cancelPendingPlaybackIssueDetection, clearPlaybackRecoveryTracking, pauseRoomForPlaybackIssue, publishState } from "../sync/player-sync-logic.js";
import { wireSeekTooltipEvents } from "../controls/player-seek-tooltip-events.js";
import { playerRuntimeState } from "./player-runtime-state.js";
import { wireMobilePlayerControlPlacement } from "../mobile/player-control-placement.js";
import { handleGlobalPlayerKeydown, togglePlaybackFromControls, seekVideoBy, previewSeekPosition, commitSeekPosition, isSyncControlCoolingDown, registerSyncControlPress, syncPlayerControls, persistVolume } from "../controls/player-control-actions.js";
import { wireVideoContextMenu } from "../video-ui/video-context-menu.js";
import {
  getVideoMutedForControls,
  getVideoVolumeForControls,
  setVideoMutedFromControls,
  setVideoVolumeFromControls,
} from "../media/chat-audio-ducking.js";

const SEEK_KEYBOARD_STEP_SECONDS = 0.1;
const SEEK_KEYBOARD_ARROW_DIRECTIONS = Object.freeze({
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
});
const seekInputsChangedByKeyboard = new WeakSet();

function getSeekInputFromKeyboardEvent(event) {
  const target = event.target;
  return target?.matches?.(".player-progress-group__seek-input[type='range']") ? target : null;
}

function handleSeekKeyboardStep(event) {
  const direction = SEEK_KEYBOARD_ARROW_DIRECTIONS[event.key];
  const input = getSeekInputFromKeyboardEvent(event);
  if (!input || !direction || event.altKey || event.ctrlKey || event.metaKey) return;

  event.preventDefault();
  const current = Number(input.value);
  const max = Number(input.max);
  if (!Number.isFinite(current) || !Number.isFinite(max)) return;

  const steppedValue = Number((current + (direction * SEEK_KEYBOARD_STEP_SECONDS)).toFixed(10));
  const nextValue = Math.max(0, Math.min(max, steppedValue));
  if (nextValue === current) return;

  input.value = String(nextValue);
  seekInputsChangedByKeyboard.add(input);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function handleSeekKeyboardCommit(event) {
  const input = getSeekInputFromKeyboardEvent(event);
  if (!input || !SEEK_KEYBOARD_ARROW_DIRECTIONS[event.key] || !seekInputsChangedByKeyboard.has(input)) return;

  seekInputsChangedByKeyboard.delete(input);
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

export function wirePlayerCoreEvents() {
  document.addEventListener("keydown", handleSeekKeyboardStep, true);
  document.addEventListener("keyup", handleSeekKeyboardCommit, true);
  configurePlayerMedia({ syncPlayerControls });
  wireVideoContextMenu({
    loadVideo: (source) => handleManualLoadRequest(source),
    removeVideo: () => handleManualLoadRequest(""),
  });
  wireMobilePlayerControlPlacement();
  document.addEventListener("keydown", handleGlobalPlayerKeydown, true);

  dom.loadVideoButton.addEventListener("click", async () => {
    await handleManualLoadRequest();
  });
  dom.videoUrlInput?.addEventListener("input", updateLoadButtonState);
  updateLoadButtonState();

  dom.playerPlayButton?.addEventListener("click", () => {
    togglePlaybackFromControls();
  });

  dom.playerBackButton?.addEventListener("click", () => {
    seekVideoBy(-10);
  });

  dom.playerForwardButton?.addEventListener("click", () => {
    seekVideoBy(10);
  });

  dom.playerSeekInput?.addEventListener("input", () => {
    previewSeekPosition();
  });

  dom.playerSeekInput?.addEventListener("change", () => {
    commitSeekPosition();
  });

  wireSeekTooltipEvents();

  dom.playerDuration?.addEventListener("click", () => {
    const duration = getFiniteDuration();
    const hasMedia = hasMediaForPlaybackControls();
    if (!hasMedia || duration <= 0) return;
    playerRuntimeState.isDurationShowingRemaining = !playerRuntimeState.isDurationShowingRemaining;
    syncPlayerControls();
  });

  dom.playerRateSelect?.addEventListener("change", () => {
    const nextRate = Number(dom.playerRateSelect.value);
    if (!Number.isFinite(nextRate) || nextRate <= 0) return;
    if (!hasMediaForPlaybackControls() || isSyncControlCoolingDown("rate")) {
      syncPlayerControls();
      return;
    }
    registerSyncControlPress("rate");
    dom.videoPlayer.playbackRate = nextRate;
    syncPlayerControls();
  });

  dom.playerMuteButton?.addEventListener("click", (event) => {
    if (!shouldToggleMuteFromVolumeButton(dom.playerVolumeGroup, event)) return;
    const isEffectivelyMuted = getVideoMutedForControls() || getVideoVolumeForControls() === 0;
    if (isEffectivelyMuted) {
      setVideoVolumeFromControls(playerRuntimeState.lastAudibleVolume > 0 ? playerRuntimeState.lastAudibleVolume : 1);
      setVideoMutedFromControls(false);
    } else {
      playerRuntimeState.lastAudibleVolume = getVideoVolumeForControls();
      setVideoMutedFromControls(true);
    }
    syncPlayerControls();
  });

  dom.playerVolumeInput?.addEventListener("input", () => {
    const vol = Number(dom.playerVolumeInput.value);
    if (Number.isFinite(vol)) {
      setVideoVolumeFromControls(vol);
      if (vol > 0) playerRuntimeState.lastAudibleVolume = vol;
      if (vol > 0 && getVideoMutedForControls()) {
        setVideoMutedFromControls(false);
      }
      const progress = `${vol * 100}%`;
      dom.playerVolumeInput.style.setProperty("--volume-progress", progress);
      dom.playerVolumeInput.closest('.player-volume-group__slider')?.style.setProperty("--volume-progress", progress);
    }
  });

  dom.playerVolumeInput?.addEventListener("change", () => {
    syncPlayerControls();
  });

  dom.playerVolumeInput?.addEventListener("pointerup", () => {
    // Quitar el foco despues de ajustar para que la barra se cierre al alejar el cursor
    dom.playerVolumeGroup?.classList.remove('u-dragging');
    dom.playerFrame?.classList.remove('player-frame--volume-control-dragging');
    dom.playerVolumeInput.blur();
    syncPlayerControls();
    window.dispatchEvent(new Event("player-volume-drag-end"));
  });

  dom.playerVolumeInput?.addEventListener("pointerdown", () => {
    dom.playerVolumeGroup?.classList.add('u-dragging');
    dom.playerFrame?.classList.add('player-frame--volume-control-dragging');
    window.dispatchEvent(new Event("player-volume-drag-start"));
  });
  dom.playerVolumeInput?.addEventListener("pointercancel", () => {
    dom.playerVolumeGroup?.classList.remove('u-dragging');
    dom.playerFrame?.classList.remove('player-frame--volume-control-dragging');
    syncPlayerControls();
    window.dispatchEvent(new Event("player-volume-drag-end"));
  });

  dom.playerVolumeGroup?.addEventListener("wheel", (e) => {
    e.preventDefault();
    const step = 0.05;
    const delta = e.deltaY < 0 ? step : -step;
    const currentVol = getVideoMutedForControls() ? 0 : getVideoVolumeForControls();
    const newVol = Math.min(1, Math.max(0, currentVol + delta));
    setVideoVolumeFromControls(newVol);
    if (newVol > 0) playerRuntimeState.lastAudibleVolume = newVol;
    if (newVol > 0 && getVideoMutedForControls()) setVideoMutedFromControls(false);
    syncPlayerControls();
  }, { passive: false });

  dom.videoPlayer.addEventListener("volumechange", () => {
    const volume = getVideoVolumeForControls();
    if (volume > 0) playerRuntimeState.lastAudibleVolume = volume;
    persistVolume(volume);
    const isVolumeInputActive = document.activeElement === dom.playerVolumeInput
      || dom.playerVolumeGroup?.classList.contains('u-dragging');
    if (!isVolumeInputActive) syncPlayerControls();
  });

  dom.videoPlayer.addEventListener("play", () => {
    if (!hasLoadedMediaSource()) return;
    rememberPlaybackPosition();
    persistPlaybackPosition();
    setVideoStatus("loaded", "En vivo");
    logEvent("video", `Play local en ${formatSeconds(dom.videoPlayer.currentTime)}.`);
    syncPlayerControls();
    if (state.player.playbackRecoveryPending || state.player.playbackRecoveryAttempting) {
      clearPlaybackRecoveryTracking();
    }
    if (!state.player.suppressVideoEvents) publishState("play");
  });

  dom.videoPlayer.addEventListener("pause", () => {
    if (!hasLoadedMediaSource() || dom.videoPlayer.ended) return;
    rememberPlaybackPosition();
    persistPlaybackPosition(true);
    setVideoStatus("loaded", "Listo");
    logEvent("video", `Pausa local en ${formatSeconds(dom.videoPlayer.currentTime)}.`);
    state.player.lastManualPauseAt = Date.now();
    syncPlayerControls();
    if (!state.player.suppressVideoEvents) publishState("pause");
  });

  dom.videoPlayer.addEventListener("ended", () => {
    if (!hasLoadedMediaSource()) return;
    setVideoStatus("loaded", "Listo");
    logEvent("video", "Video terminado.");
    persistPlaybackPosition(true);
    syncPlayerControls(true);
  });

  dom.videoPlayer.addEventListener("seeked", () => {
    rememberPlaybackPosition();
    persistPlaybackPosition(true);
    logEvent("video", `Seek local a ${formatSeconds(dom.videoPlayer.currentTime)}.`);
    state.player.lastManualSeekAt = Date.now();
    syncPlayerControls(true);
    if (state.player.remoteSeekPending) {
      state.player.remoteSeekPending = false;
      if (state.player.remoteSeekTimeoutId) {
        window.clearTimeout(state.player.remoteSeekTimeoutId);
        state.player.remoteSeekTimeoutId = null;
      }
      return;
    }
    if (!state.player.suppressVideoEvents) publishState("seek");
  });

  dom.videoPlayer.addEventListener("ratechange", () => {
    logEvent("video", `Velocidad local ${dom.videoPlayer.playbackRate}x.`);
    syncPlayerControls();
    if (!state.player.suppressVideoEvents) publishState("rate");
  });

  dom.videoPlayer.addEventListener("loadedmetadata", () => {
    if (!hasLoadedMediaSource()) return;
    state.player.hasPlayableVideo = true;
    playerRuntimeState.isDurationShowingRemaining = false;
    setVideoStatus("loading", "Cargando video");
    clearPlaybackErrorTracking();
    clearSlowLoadPromptTracking();
    announceVideoActivity();
    announceVideoLoadCompletion();
    syncPlayerControls(true);
    attemptPlaybackRecovery("loadedmetadata");
  });

  dom.videoPlayer.addEventListener("loadeddata", () => {
    if (!hasLoadedMediaSource()) return;
    cancelPendingPlaybackIssueDetection();
    clearPlaybackErrorTracking();
    setVideoStatus("loaded", dom.videoPlayer.paused ? "Listo" : "En vivo");
    attemptPlaybackRecovery("loadeddata");
    void prepareVideoFingerprintAndPrompt();
  });

  dom.videoPlayer.addEventListener("canplay", () => {
    if (!hasLoadedMediaSource()) return;
    cancelPendingPlaybackIssueDetection();
    clearPlaybackErrorTracking();
    setVideoStatus("loaded", dom.videoPlayer.paused ? "Listo" : "En vivo");
    attemptPlaybackRecovery("canplay");
  });

  dom.videoPlayer.addEventListener("playing", () => {
    if (!hasLoadedMediaSource()) return;
    cancelPendingPlaybackIssueDetection();
    clearPlaybackErrorTracking();
    setVideoStatus("loaded", "En vivo");
    attemptPlaybackRecovery("playing");
  });

  dom.videoPlayer.addEventListener("durationchange", () => {
    syncPlayerControls(true);
  });

  dom.videoPlayer.addEventListener("timeupdate", () => {
    rememberPlaybackPosition();
    persistPlaybackPosition();
    syncPlayerControls();
  });

  dom.videoPlayer.addEventListener("waiting", () => {
    if (!hasLoadedMediaSource()) return;
    logEvent("video", `Buffering local en ${formatSeconds(dom.videoPlayer.currentTime)}.`);
    setVideoStatus("loading", "Cargando video");
    pauseRoomForPlaybackIssue("waiting");
  });

  dom.videoPlayer.addEventListener("stalled", () => {
    if (!hasLoadedMediaSource()) return;
    logEvent("video", `Video trabado localmente en ${formatSeconds(dom.videoPlayer.currentTime)}.`);
    setVideoStatus("loading", "Cargando video");
    pauseRoomForPlaybackIssue("stalled");
  });

  dom.videoPlayer.addEventListener("loadstart", () => {
    if (!dom.videoPlayer.currentSrc && !dom.videoPlayer.src) return;
    setVideoStatus("loading", "Cargando video");
  });

  dom.videoPlayer.addEventListener("error", () => {
    if (!hasLoadedMediaSource()) return;
    schedulePlaybackErrorConfirmation();
  });

  dom.videoPlayer.addEventListener("emptied", () => {
    state.player.hasPlayableVideo = false;
    playerRuntimeState.isDurationShowingRemaining = false;
    clearPlaybackErrorTracking();
    clearSlowLoadPromptTracking();
    if (!hasLoadedMediaSource()) setVideoStatus("empty", "Sin contenido");
    syncPlayerControls(true);
  });

  return {
    togglePlayback: () => togglePlaybackFromControls(),
  };
}
