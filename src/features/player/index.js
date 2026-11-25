// Coordinacion general del player: reexporta sync de video y fullscreen sin romper imports existentes.
import { wireFullscreenEvents } from "./fullscreen/fullscreen.js";
import { wireMiniPlayerEvents } from "./mini-player/mini-player.js";
import { clearVideoSource, setVideoSource, waitForVideoMetadata } from "./media/player-video-source.js";
import { wirePlayerCoreEvents } from "./runtime/player-events.js";
import { configurePlayerMediaPort } from "./sync/player-sync-logic.js";
import { wirePlayerControlLayouts } from "./controls/player-controls-layout.js";
import { wirePlayerVolumeLayouts } from "./controls/player-volume-layout.js";
import { wireVideoHostingDialog } from "./video-ui/video-hosting-dialog.js";

export { initializePlayer } from "./runtime/player-initialization.js";
export {
  clearVideoSource,
  loadVideoFromUrl,
  setVideoSource,
  setVideoStatus,
  waitForVideoMetadata,
} from "./media/player-video-source.js";
export {
  handleRemoteState,
  publishState,
  publishCurrentRoomState,
  resetRemoteStateApplicationQueue,
} from "./sync/player-sync-logic.js";
export {
  handleFullscreenChange,
  snapFullscreenScroll,
  togglePageFullscreen,
} from "./fullscreen/fullscreen.js";

export function wirePlayerEvents() {
  configurePlayerMediaPort({ clearVideoSource, setVideoSource, waitForVideoMetadata });
  const playerInteractions = wirePlayerCoreEvents();
  wireMiniPlayerEvents();
  wireFullscreenEvents(playerInteractions);
  wirePlayerControlLayouts();
  wirePlayerVolumeLayouts();
  wireVideoHostingDialog();
}
