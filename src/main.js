// Punto de entrada: inicializa la app y conecta los modulos principales.
import "../public/firebase-config.js";
import "./features/tooltip/tooltip-page-lifecycle.js";

import {
  dom,
} from "./core/dom.js";
import { initializeDebugMode } from "./core/debug-mode.js";
import {
  state,
  applyInitialDefaults,
  detectTerminalLogEndpoint,
  logEvent,
} from "./core/state.js";
import {
  normalizeRoomCode,
} from "./core/utils.js";
import {
  hydrateIcons,
  initializeUi,
  setConnection,
} from "./features/icons-tooltips.js";
import {
  wireLayoutMetrics,
} from "./features/layout/index.js";
import { wireLobbyKeyboardRestore } from "./features/lobby/lobby-keyboard.js";
import { wireLobbyAppInstall } from "./features/lobby/lobby-app-install.js";
import { wireAboutDialogScrollbar } from "./features/about-dialog-scrollbar.js";
import {
  renderPresence,
  wireIdentityEvents,
} from "./features/presence/index.js";
import {
  showLobby,
  initializeAboutDialog,
} from "./features/session/session-ui.js";
import { joinRoom, wireRoomEvents } from "./features/room/index.js";
import { requestRoomEntry } from "./features/room/room-firebase-access.js";
import { wireTouchHover } from "./core/touch-interactions.js";
import { installConsoleLogCapture, wireDebugPanelTools } from "./features/diagnostics/debug-panel.js";
import { wireMobileKeyboardDiagnostics } from "./features/diagnostics/mobile-keyboard-diagnostics.js";
import { openDialogTestRoute } from "./features/dialog-test-routes.js";
import { wireLobbyLayoutVariants } from "./features/lobby/lobby-layout-variants.js";

const requestedRoom = normalizeRoomCode(new URLSearchParams(window.location.search).get("room") || "");

initializeDebugMode();
installConsoleLogCapture();
wireLobbyAppInstall();

document.body.classList.remove('page-context--ready');
applyInitialDefaults();
wireLobbyLayoutVariants();
wireLayoutMetrics();
wireLobbyKeyboardRestore();
initializeUi();
initializeAboutDialog();
wireAboutDialogScrollbar();
renderPresence();
wireRoomEvents();
wireTouchHover(document.body, {
  selector: [
    "#sessionView .chat-area__collapse-hover-zone",
    "#sessionView button:not(:disabled):not(#copyInviteButton):not(#backToLobbyButton):not(#editNameButton):not(#confirmNameButton):not(#collapseChatButton):not(#expandChatButton)",
    "body:not(.page-context--lobby) .app-dialog button:not(:disabled):not(#closeAboutDialogButton):not(#firebaseAccessCloseButton):not(#firebaseAccessLocalButton):not(#firebaseAccessSubmitButton)",
    "body:not(.page-context--lobby) .player-inline-dialog button:not(:disabled)",
    "body:not(.page-context--lobby) #messageMenu button:not(:disabled)",
    "body:not(.page-context--lobby) .image-lightbox button:not(:disabled)",
    "body:not(.page-context--lobby) .video-context-menu button:not(:disabled)",
    "body:not(.page-context--lobby) .video-load-popover button:not(:disabled)",
    "body:not(.page-context--lobby) .chat-link-confirmation button:not(:disabled)",
  ].join(", "),
});
wireTouchHover(dom.createRoomButton);
wireTouchHover(dom.joinRoomButton);
wireTouchHover(dom.lobbyAppInstallButton);
wireTouchHover(dom.lobbyAppInstallCloseButton);
wireTouchHover(dom.lobbyAppInstallDoneButton);
wireTouchHover(dom.closeAboutDialogButton);
wireTouchHover(dom.firebaseAccessCloseButton);
wireTouchHover(dom.firebaseAccessLocalButton);
wireTouchHover(dom.firebaseAccessSubmitButton);
wireTouchHover(dom.copyInviteButton, {
  onDeactivate: () => dom.copyInviteButton?.blur(),
});
wireTouchHover(dom.backToLobbyButton, {
  delay: 0,
  onDeactivate: () => dom.backToLobbyButton?.blur(),
});
wireTouchHover(dom.aboutButton, {
  // Este botón debe reflejar el touch desde que comienza, no después de una
  // pulsación larga; el estado se limpia al soltar.
  delay: 0,
  // En móvil el botón puede quedar enfocado tras tocarlo y conservar el
  // estilo de :focus-visible aunque ya haya terminado la pulsación.
  onDeactivate: () => dom.aboutButton?.blur(),
});
wireIdentityEvents();
wireTouchHover(dom.editNameButton, { delay: 0 });
wireTouchHover(dom.confirmNameButton, { delay: 0 });
wireDebugPanelTools();
wireMobileKeyboardDiagnostics();
window.addEventListener("load", hydrateIcons);
window.addEventListener("load", openDialogTestRoute, { once: true });
window.addEventListener("load", () => {
  document.body.classList.add('page-context--ready');
});
if (window.CINE_JUNTOS_TERMINAL_LOGS) {
  detectTerminalLogEndpoint();
}

window.addEventListener("pagehide", () => {
  if (state.session.transport) {
    state.session.transport.close();
  }
});

window.addEventListener("beforeunload", () => {
  if (state.session.transport) {
    state.session.transport.close();
  }
});

if (requestedRoom) {
  dom.roomInput.value = requestedRoom;
  dom.roomInput.dispatchEvent(new Event("input", { bubbles: true }));
} else {
  setConnection("local", "Modo local");
  showLobby();
}

if (requestedRoom) {
  window.addEventListener(
    "load",
    () => {
      void requestRoomEntry(requestedRoom, "join", joinRoom);
    },
    { once: true },
  );
}

logEvent("app", "Interfaz lista. Video de ejemplo precargado.");
