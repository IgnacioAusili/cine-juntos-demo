import { dom } from "../../core/dom.js";
import { state, getDisplayName, LAST_ROOM_KEY, logEvent } from "../../core/state.js";
import { renderPresence } from "../presence/index.js";
import { setConnection } from "../icons-tooltips.js";
import {
  setHostBadge,
  setSyncStatus,
  showLobby,
} from "../session/session-ui.js";
import { removeActiveTabRecord } from "./room-access.js";
import { invalidateRoomOperation, isRoomOperationCurrent, clearUrlRoom } from "./room-navigation.js";
import { setInviteCopyFeedback } from "./room-invite.js";
import { loadRoomFeatures } from "./room-features.js";

export async function leaveRoom() {
  const { chat } = await loadRoomFeatures();
  const operationId = invalidateRoomOperation();
  chat.finishSystemMessageHydration();
  const activeTransport = state.session.transport;
  const activeRoom = state.session.activeRoom;

  state.session.transport = null;
  state.session.activeRoom = "";
  removeActiveTabRecord();

  try {
    await activeTransport?.close?.();
  } catch (error) {
    logEvent("error", "No se pudo cerrar la sala " + (activeRoom || "activa") + ": " + (error.message || error));
  }

  if (!isRoomOperationCurrent(operationId)) return;

  state.session.knownParticipants = new Set([state.session.clientId]);
  state.session.knownMembers = new Map([[state.session.clientId, getDisplayName()]]);
  state.chat.lastMessageIds = new Set();
  chat.resetPageUnread();
  state.chat.replyTargets = { external: null, overlay: null, mini: null };
  state.player.lastRemoteState = null;
  state.player.remoteStateActive = false;

  dom.roomBadge.textContent = "Sin sala";
  setInviteCopyFeedback(false);
  dom.roomInput.value = localStorage.getItem(LAST_ROOM_KEY) || "";
  dom.messages.innerHTML = "";
  dom.overlayMessages.innerHTML = "";
  renderPresence();
  setHostBadge(false);
  chat.setInsideChatVisible(false, { source: "leave-room", skipScrollLock: true });
  chat.resetInsideUnread();
  chat.renderReplyPreview();
  clearUrlRoom();
  setConnection("local", "Modo local");
  setSyncStatus("Listo");
  showLobby();
  logEvent("room", "Se volvió a la entrada desde " + (activeRoom || "la sala") + ".");
}
