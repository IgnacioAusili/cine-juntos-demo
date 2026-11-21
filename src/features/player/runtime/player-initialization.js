import {
  dom,
} from "../../../core/dom.js";
import { state } from "../../../core/state.js";
import { configureRateSelectMenu, initializeRateSelectMenu } from "../controls/player-rate-menu.js";
import { hideSeekTooltip } from "../controls/player-seek-tooltip-view.js";
import { seekTooltipState } from "../controls/player-seek-tooltip-state.js";
import { setVideoStatus } from "../media/player-video-source.js";
import { clearSlowLoadPromptTracking } from "../media/player-media.js";
import { playerRuntimeState } from "./player-runtime-state.js";
import { resetSyncControlCooldown, readPersistedVolume, syncPlayerControls } from "../controls/player-control-actions.js";
import { getVideoVolumeForControls, setVideoVolumeFromControls } from "../media/chat-audio-ducking.js";

const PLAYER_CONTROL_STYLES = new Set(["line"]);

export function initializePlayer() {
  playerRuntimeState.isDurationShowingRemaining = false;
  playerRuntimeState.pendingLoadCompletionAnnouncement = false;
  playerRuntimeState.pendingLoadCompletionAnimateSystemGroups = true;
  playerRuntimeState.pendingVideoActivityAnnouncement = false;
  state.ui.seekDragActive = false;
  dom.playerFrame?.classList.remove('player-frame--seek-control-dragging');
  resetSyncControlCooldown("rate");
  seekTooltipState.pointerId = null;
  hideSeekTooltip();
  applyPlayerControlStyle("line");
  clearSlowLoadPromptTracking();
  const persistedVolume = readPersistedVolume();
  if (persistedVolume !== null) {
    setVideoVolumeFromControls(persistedVolume);
    if (persistedVolume > 0) playerRuntimeState.lastAudibleVolume = persistedVolume;
  } else if (getVideoVolumeForControls() > 0) {
    playerRuntimeState.lastAudibleVolume = getVideoVolumeForControls();
  }
  setVideoStatus("empty", "Sin contenido");
  configureRateSelectMenu({ hideSeekTooltip });
  initializeRateSelectMenu();
  syncPlayerControls(true);
}


function applyPlayerControlStyle(style) {
  const nextStyle = PLAYER_CONTROL_STYLES.has(style) ? style : "line";
  dom.playerFrame?.setAttribute("data-control-style", nextStyle);
}
