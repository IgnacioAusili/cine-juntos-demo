import {
  dom,
} from "../core/dom.js";
import { focusDialogLabel } from "../core/dialog-focus.js";
import { isDebugMode } from "../core/debug-mode.js";
import {
  showErrorDialog,
  showLoadReplaceDialog,
  showResumeVideoDialog,
  showSlowLoadDialog,
  showSession,
} from "./session/session-ui.js";
import { loadRoomFeatures } from "./room/room-features.js";

export const DIALOG_TEST_ROUTES = Object.freeze({
  about: "Sobre este proyecto",
  error: "No se pudo cargar el video",
  "slow-load": "La carga del video está tardando",
  "confirm-load": "Cargar otro video",
  resume: "Retomar reproducción",
  "debug-panel": "Registros de la página",
  "image-lightbox": "Visor de imagen",
});

export const PLAYER_TEST_ROUTES = Object.freeze({
  loading: "Reproductor en estado de carga",
});

function getDialogTestName() {
  const match = window.location.pathname.match(/^\/test\/dialog\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]).toLowerCase() : "";
}

function getPlayerTestName() {
  const match = window.location.pathname.match(/^\/test\/player\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]).toLowerCase() : "";
}

export async function openDialogTestRoute() {
  if (!isDebugMode()) return;

  const playerTestName = getPlayerTestName();
  if (playerTestName === "loading") {
    const roomFeatures = await loadRoomFeatures();
    showSession();
    dom.emptyPlayer?.classList.add('u-hidden');
    dom.videoPlayer?.removeAttribute("src");
    roomFeatures.player.setVideoStatus("loading", "Cargando video");
    dom.playerFrame?.classList.add('player-frame--overlay-visible');
    return;
  }

  const name = getDialogTestName();
  if (!name || !Object.hasOwn(DIALOG_TEST_ROUTES, name)) return;
  let roomFeatures = null;
  if (["error", "slow-load", "confirm-load", "resume", "image-lightbox"].includes(name)) {
    roomFeatures = await loadRoomFeatures();
  }

  switch (name) {
    case "about":
      dom.aboutButton?.click();
      break;
    case "error":
      showSession();
      showErrorDialog("Este es un error de reproducción de prueba.");
      break;
    case "slow-load":
      showSession();
      void showSlowLoadDialog("Este diálogo simula una carga de video lenta.");
      break;
    case "confirm-load":
      showSession();
      void showLoadReplaceDialog("Este diálogo simula la carga de otro video.");
      break;
    case "resume":
      showSession();
      void showResumeVideoDialog(
        'Este video ya lo has reproducido antes en <span class="player-dialog__resume-time">1:23</span> ¿Quieres retomar desde ahí?',
      );
      break;
    case "debug-panel":
      dom.debugPanelDialog?.showModal();
      focusDialogLabel(dom.debugPanelDialog);
      break;
    case "image-lightbox":
      roomFeatures.chat.openLightboxForTest();
      break;
    default:
      break;
  }
}
