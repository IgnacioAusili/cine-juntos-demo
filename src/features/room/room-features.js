import { dom } from "../../core/dom.js";
import { setResponsiveSessionLayoutSync } from "../session/session-layout-sync.js";

let roomFeaturesPromise = null;

function loadRoomStyles() {
  if (import.meta.env?.PROD === true) {
    return import("../../../public/styles.css");
  }

  const href = new URL("../../../public/styles.css", import.meta.url).href;
  const existingLink = document.querySelector('link[data-room-styles="true"]');
  if (existingLink?.sheet) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const link = existingLink || document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.roomStyles = "true";
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", () => {
      link.remove();
      reject(new Error("No se pudieron cargar los estilos de la sala."));
    }, { once: true });
    if (!existingLink) document.head.append(link);
  });
}

export function loadRoomFeatures() {
  if (!roomFeaturesPromise) {
    roomFeaturesPromise = Promise.all([
      import("../chat/index.js"),
      import("../player/index.js"),
      import("../chat/dock/chat-responsive-layout.js"),
      import("../chat/dock/component-aspect-layout.js"),
      import("../player/fullscreen/mobile-fullscreen-orientation.js"),
      import("../player/mobile/mobile-chat-keyboard-controls.js"),
      import("../chat/dock/mobile-chat-header.js"),
      import("../player/mobile/mobile-landscape-video-snap.js"),
      import("./room-player-state.js"),
      loadRoomStyles(),
    ]).then(([chat, player, responsiveChat, componentAspect, fullscreen, keyboard, bottomChatHeader, videoSnap, roomPlayerState]) => {
      setResponsiveSessionLayoutSync(responsiveChat.syncResponsiveSessionLayout);
      chat.wireChatEvents();
      player.wirePlayerEvents();
      keyboard.wireMobileChatKeyboardControls();
      fullscreen.wireMobileFullscreenOrientation();
      videoSnap.wireMobileLandscapeVideoSnap();
      chat.buildEmojiPicker();
      player.initializePlayer();
      chat.setInsideChatStyle(chat.getPersistedInsideChatStyle());
      chat.setInsideChatVisible(false);
      chat.setChatDock(localStorage.getItem("cine-juntos-chat-dock") || "right", {
        skipTransition: true,
        preserveScroll: true,
      });
      chat.restoreExternalChatCollapsed();
      bottomChatHeader.wireMobileBottomChatHeader();
      chat.syncChatAutoExpandControls();
      chat.updateCollapseButton();
      chat.updateCharCounter(dom.messageInput, false);
      chat.updateCharCounter(dom.overlayMessageInput, true);

      return {
        chat,
        player,
        syncComponentAspectLayoutNow: componentAspect.syncComponentAspectLayoutNow,
        resetRoomPlayerState: roomPlayerState.resetRoomPlayerState,
      };
    }).catch((error) => {
      roomFeaturesPromise = null;
      throw error;
    });
  }

  return roomFeaturesPromise;
}
