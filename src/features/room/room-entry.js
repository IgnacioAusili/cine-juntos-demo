import { dom } from "../../core/dom.js";
import {
  state,
  getDisplayName,
  getPreferredVideoUrlInput,
  logEvent,
} from "../../core/state.js";
import { MAX_ROOM_PARTICIPANTS } from "../../core/anti-spam-config.js";
import { createTransport } from "../../services/transportFactory.js";
import {
  renderMembers,
  renderPresence,
} from "../presence/index.js";
import { setConnection } from "../icons-tooltips.js";
import { loadRoomFeatures } from "./room-features.js";
import {
  getUserScrollIntentVersion,
  setHostBadge,
  setSyncStatus,
  showLobby,
  showSession,
  watchRoomEntryVideoFocus,
} from "../session/session-ui.js";
import {
  getRoomTabLimitConflictCount,
  writeActiveTabRecord,
} from "./room-access.js";
import {
  rememberLastRoom,
  resetRoomEntryButtons,
  sanitizeRoomInput,
  syncJoinRoomButtonState,
} from "./room-input.js";
import {
  beginRoomOperation,
  isRoomOperationCurrent,
  updateUrlRoom,
} from "./room-navigation.js";
import { setInviteCopyFeedback } from "./room-invite.js";

const ROOM_ENTRY_FEEDBACK_MIN_DURATION_MS = 250;

async function closeTransport(transport) {
  try {
    await transport?.close?.();
  } catch {
    // Un transporte de una entrada cancelada ya no tiene estado que conservar.
  }
}

function keepEntryFeedbackVisible(startedAt) {
  const remaining = Math.max(
    0,
    ROOM_ENTRY_FEEDBACK_MIN_DURATION_MS - (performance.now() - startedAt),
  );
  if (!remaining) return Promise.resolve();
  return new Promise((resolve) => window.setTimeout(resolve, remaining));
}

export async function joinRoom(rawRoomCode, sourceButton = "join") {
  const roomCode = sanitizeRoomInput(rawRoomCode);
  if (!roomCode) {
    setSyncStatus("Codigo invalido.");
    return;
  }
  rememberLastRoom(roomCode);
  const userScrollIntentAtEntry = getUserScrollIntentVersion();

  const tabLimitConflictCount = getRoomTabLimitConflictCount();
  if (tabLimitConflictCount) {
    setSyncStatus("Límite de 1 sala activa alcanzado. Cerrá la otra pestaña o sala activa.");
    logEvent("room", "Bloqueado: ya hay " + tabLimitConflictCount + " pestaña(s) activas en esta sesión.");
    return;
  }
  const operationId = beginRoomOperation();

  setConnection("starting", "Conectando...");
  setSyncStatus("Ingresando a " + roomCode + "...");
  const loadingButton = sourceButton === "create" ? dom.createRoomButton : dom.joinRoomButton;
  const inactiveButton = sourceButton === "create" ? dom.joinRoomButton : dom.createRoomButton;
  if (loadingButton) {
    loadingButton.disabled = true;
    loadingButton.dataset.loading = "true";
    loadingButton.setAttribute("aria-busy", "true");
  }
  if (inactiveButton) {
    inactiveButton.disabled = true;
    delete inactiveButton.dataset.loading;
    inactiveButton.removeAttribute("aria-busy");
  }
  const loadingStartedAt = performance.now();

  logEvent("room", "Entrando a sala " + roomCode + ".");

  let roomEntryVideoFocus = null;
  let nextTransport = null;
  let roomFeatures = null;
  let connectStarted = false;
  try {
    roomFeatures = await loadRoomFeatures();
    nextTransport = await createTransport(roomCode);
    roomFeatures.chat.resetChatHistoryPaging();
    roomFeatures.chat.beginSystemMessageHydration();
    const previousTransport = state.session.transport;
    dom.messages.innerHTML = "";
    dom.overlayMessages.innerHTML = "";
    state.chat.lastMessageIds = new Set();
    roomFeatures.chat.resetPageUnread();
    state.chat.replyTargets = { external: null, overlay: null, mini: null };
    if (!isRoomOperationCurrent(operationId)) {
      await closeTransport(nextTransport);
      return;
    }

    state.session.knownParticipants = new Set([state.session.clientId]);
    state.session.knownMembers = new Map([[state.session.clientId, getDisplayName()]]);

    const whenCurrent = (handler) => (...args) => {
      if (isRoomOperationCurrent(operationId)) return handler(...args);
      return undefined;
    };
    const connectionHandlers = {
      onState: whenCurrent((payload) => roomFeatures.player.handleRemoteState(payload, nextTransport)),
      onMemberJoined: whenCurrent(roomFeatures.player.publishCurrentRoomState),
      onStateRequested: whenCurrent(roomFeatures.player.publishCurrentRoomState),
      onMessage: whenCurrent(roomFeatures.chat.renderMessage),
      onMessageUpdated: whenCurrent(roomFeatures.chat.updateRenderedMessage),
      onMembers: whenCurrent(renderMembers),
      onConnection: whenCurrent(setConnection),
      onStatus: whenCurrent(setSyncStatus),
    };

    dom.roomBadge.textContent = roomCode;
    await keepEntryFeedbackVisible(loadingStartedAt);
    if (!isRoomOperationCurrent(operationId)) {
      await closeTransport(nextTransport);
      return;
    }
    showSession();
    roomFeatures.syncComponentAspectLayoutNow();
    roomEntryVideoFocus = watchRoomEntryVideoFocus(userScrollIntentAtEntry);
    // Reiniciar antes de conectar para no borrar el primer estado remoto recibido.
    roomFeatures.resetRoomPlayerState();
    if (sourceButton !== "create") {
      const previousEventSuppression = state.player.suppressVideoEvents;
      state.player.suppressVideoEvents = true;
      try {
        // Al entrar, la fuente del reproductor debe venir del estado vigente
        // de esta sala, no quedarse de una sala anterior en este navegador.
        roomFeatures.player.clearVideoSource(false, { inputValue: getPreferredVideoUrlInput() });
      } finally {
        state.player.suppressVideoEvents = previousEventSuppression;
      }
    }
    connectStarted = true;
    await nextTransport.connect(connectionHandlers);
    if (!isRoomOperationCurrent(operationId)) {
      roomEntryVideoFocus?.cancel();
      await closeTransport(nextTransport);
      return;
    }

    await Promise.resolve(previousTransport?.close?.()).catch(() => {});
    if (!isRoomOperationCurrent(operationId)) {
      roomEntryVideoFocus?.cancel();
      await closeTransport(nextTransport);
      return;
    }

    state.session.transport = nextTransport;
    writeActiveTabRecord(roomCode);
    state.session.activeRoom = roomCode;
    if (sourceButton === "create") {
      roomFeatures.player.publishCurrentRoomState();
    }
    roomFeatures.chat.finishSystemMessageHydration();
    rememberLastRoom(roomCode);
    dom.roomInput.value = roomCode;
    syncJoinRoomButtonState();
    dom.roomBadge.textContent = roomCode;
    setInviteCopyFeedback(false);
    renderPresence();
    updateUrlRoom(roomCode, nextTransport.mode);

    showSession();
    roomFeatures.syncComponentAspectLayoutNow();
    setHostBadge(state.session.hostRoomCode === roomCode);
    roomFeatures.chat.setInsideChatVisible(false, { source: "room-entry", skipScrollLock: true });
    roomFeatures.chat.resetInsideUnread();
    roomFeatures.chat.renderReplyPreview();
    roomEntryVideoFocus.activate();
    void roomFeatures.chat.fillChatHistoryViewport();
    setSyncStatus("Sala activa.");
    logEvent("room", "Sala " + roomCode + " activa.");
  } catch (error) {
    if (!isRoomOperationCurrent(operationId)) {
      roomEntryVideoFocus?.cancel();
      if (connectStarted) await closeTransport(nextTransport);
      return;
    }
    roomEntryVideoFocus?.cancel();
    roomFeatures?.chat.finishSystemMessageHydration();
    if (connectStarted) await closeTransport(nextTransport);
    await keepEntryFeedbackVisible(loadingStartedAt);
    if (!isRoomOperationCurrent(operationId)) return;
    showLobby();
    console.error(error);
    if (error?.code === "ROOM_FULL") {
      setSyncStatus("La sala " + roomCode + " ya alcanzó el máximo de " + MAX_ROOM_PARTICIPANTS + " participantes.");
      logEvent("room", "Ingreso bloqueado: " + roomCode + " completa.");
      return;
    }
    setConnection("error", "Sin conexion");
    setSyncStatus("No se pudo entrar a la sala.");
    logEvent("error", "No se pudo entrar a " + roomCode + ": " + (error.message || error));
  } finally {
    if (isRoomOperationCurrent(operationId)) {
      resetRoomEntryButtons();
    }
  }
}
