import {
  getChatAudioMimeType,
  MAX_CHAT_AUDIO_SIZE_BYTES,
  STALE_MEMBER_TIMEOUT_MS,
} from "../core/utils.js";
import {
  MAX_ROOM_PARTICIPANTS,
  ROOM_PARTICIPANT_LIMIT_ENABLED,
} from "../core/anti-spam-config.js";
import { createRandomId } from "../core/random-id.js";
import { state, getDisplayName, logEvent } from "../core/state.js";

export function createLocalTransport(roomCode, firebaseError = null) {
  const channelName = `cine-juntos:${roomCode}`;
  const channel = "BroadcastChannel" in window ? new BroadcastChannel(channelName) : null;
  const storageKey = `${channelName}:event`;
  const stateKey = `${channelName}:state`;
  const memberKey = `${channelName}:member:${state.session.clientId}`;
  const seenPackets = new Set();
  let handlers = {};
  let heartbeat = null;
  let stateRequestFallbackTimer = null;
  let messageHandler = null;
  let storageHandler = null;
  let relaySource = null;
  let relayReady = false;
  let relayFailureLogged = false;
  let receivedRoomState = false;
  let localMembers = readLocalMembers(roomCode);
  let latestState = readLocalState(stateKey);
  const canUseRelay = Boolean(window.CINE_JUNTOS_LOCAL_RELAY && "EventSource" in window);

  const relayPacket = (packet) => {
    if (!relayReady) return Promise.resolve();
    const url = new URL("/__local-relay", window.location.origin);
    url.searchParams.set("room", roomCode);
    url.searchParams.set("client", state.session.clientId);
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(packet),
    }).then((response) => {
      if (!response.ok) throw new Error(`Servidor local respondió ${response.status}.`);
    }).catch((error) => {
      if (!relayFailureLogged) {
        relayFailureLogged = true;
        logEvent("local", `Se perdió el puente entre navegadores: ${error.message || error}.`);
      }
    });
  };

  const renderLocalMembers = () => {
    handlers.onMembers?.(localMembers);
  };

  const publishLocalMember = (requestRoster) => {
    const member = postLocalMember(channel, storageKey, memberKey, requestRoster, relayPacket);
    localMembers[member.id] = member;
    renderLocalMembers();
  };

  const receive = (packet) => {
    if (!packet || packet.from === state.session.clientId) return;
    if (rememberPacket(seenPackets, packet.id)) return;

    if (packet.kind === "state") {
      receivedRoomState = true;
      if (stateRequestFallbackTimer) window.clearTimeout(stateRequestFallbackTimer);
      latestState = packet.payload;
      writeLocalState(stateKey, latestState);
      handlers.onState?.(latestState);
    }

    if (packet.kind === "state-request") {
      const stateSnapshot = latestState || readLocalState(stateKey);
      if (stateSnapshot) {
        void postLocalEvent(channel, storageKey, "state", stateSnapshot, relayPacket);
      }
    }

    if (packet.kind === "message") {
      handlers.onMessage?.(packet.payload);
    }

    if (packet.kind === "message-reaction") {
      handlers.onMessageUpdated?.({ id: packet.payload?.id, reaction: packet.payload?.reaction });
    }

    if (packet.kind === "member") {
      rememberLocalMember(roomCode, packet.payload);
      if (packet.payload?.id) {
        localMembers[packet.payload.id] = packet.payload;
      }
      renderLocalMembers();
      if (packet.payload?.requestRoster) {
        publishLocalMember(false);
      }
    }

    if (packet.kind === "member-left") {
      removeLocalMember(roomCode, packet.payload?.id);
      delete localMembers[packet.payload?.id];
      renderLocalMembers();
    }
  };

  return {
    mode: "local",
    async connect(nextHandlers) {
      handlers = nextHandlers;
      localMembers = readLocalMembers(roomCode);
      if (
        ROOM_PARTICIPANT_LIMIT_ENABLED &&
        !localMembers[state.session.clientId] &&
        Object.keys(localMembers).length >= MAX_ROOM_PARTICIPANTS
      ) {
        const roomFullError = new Error("Sala completa.");
        roomFullError.code = "ROOM_FULL";
        throw roomFullError;
      }
      if (firebaseError) {
        handlers.onConnection?.("error", "Firebase sin conexion");
        handlers.onStatus?.(`Firebase fallo (${firebaseError.code || firebaseError.message || "sin detalle"}). Modo local activo.`);
      } else {
        handlers.onConnection?.("local", "Modo local");
      }
      logEvent("local", firebaseError ? "Transporte local conectado por fallo de Firebase." : "Transporte local conectado.");
      messageHandler = (event) => receive(event.data);
      storageHandler = (event) => {
        if (event.key === storageKey && event.newValue) receive(JSON.parse(event.newValue));
        if (event.key?.startsWith(`${channelName}:member:`)) {
          localMembers = {
            ...localMembers,
            ...readLocalMembers(roomCode),
          };
          renderLocalMembers();
        }
      };
      channel?.addEventListener("message", messageHandler);
      window.addEventListener("storage", storageHandler);

      if (canUseRelay) {
        const relayUrl = new URL("/__local-relay", window.location.origin);
        relayUrl.searchParams.set("room", roomCode);
        relayUrl.searchParams.set("client", state.session.clientId);
        relayUrl.searchParams.set("name", getDisplayName());
        relaySource = new EventSource(relayUrl);
        relaySource.onopen = () => {
          relayReady = true;
          relayFailureLogged = false;
          handlers.onConnection?.("local", "Modo local compartido");
          handlers.onStatus?.("Puente local activo; la sala se comparte entre navegadores.");
          logEvent("local", "Puente local entre navegadores conectado.");
          publishLocalMember(false);
          if (!receivedRoomState) requestLocalState();
        };
        relaySource.onmessage = (event) => {
          try {
            receive(JSON.parse(event.data));
          } catch (error) {
            logEvent("error", `Evento del puente local inválido: ${error.message || error}.`);
          }
        };
        relaySource.onerror = () => {
          const wasReady = relayReady;
          relayReady = false;
          if (wasReady) {
            handlers.onStatus?.("El puente local se desconectó; esperando al servidor local.");
            logEvent("local", "Puente local entre navegadores desconectado.");
          }
        };
      }

      publishLocalMember(true);
      if (canUseRelay) {
        stateRequestFallbackTimer = window.setTimeout(() => {
          if (!relayReady && !receivedRoomState) requestLocalState();
        }, 750);
      } else {
        requestLocalState();
      }
      heartbeat = window.setInterval(() => {
        publishLocalMember(false);
      }, 10000);
      renderLocalMembers();
    },
    async loadOlderMessages() {
      return { messages: [], hasMore: false };
    },
    async sendState(payload) {
      latestState = payload;
      writeLocalState(stateKey, latestState);
      await postLocalEvent(channel, storageKey, "state", payload, relayPacket);
      logEvent("local", `Estado enviado: ${payload.action}.`);
    },
    async sendMessage(payload) {
      await postLocalEvent(channel, storageKey, "message", payload, relayPacket);
      logEvent("local", "Mensaje enviado.");
    },
    async uploadAudio(file) {
      if (!file || !Number.isFinite(file.size) || file.size <= 0) {
        throw new Error("El archivo de audio está vacío o no se pudo leer.");
      }
      if (file.size > MAX_CHAT_AUDIO_SIZE_BYTES) {
        throw new Error("El audio supera el límite de 10 MB.");
      }
      if (!getChatAudioMimeType(file)) {
        throw new Error("El formato del audio no es compatible.");
      }
      return { url: await readFileAsDataUrl(file) };
    },
    async updateMessageReaction(message, emoji) {
      const messageId = message?.id;
      if (!messageId || typeof emoji !== "string" || !emoji) return;
      const userId = state.session.clientId;
      const nextEmoji = message.reactions?.[userId] === emoji ? null : emoji;
      const reaction = { userId, emoji: nextEmoji };
      await postLocalEvent(channel, storageKey, "message-reaction", { id: messageId, reaction }, relayPacket);
      handlers.onMessageUpdated?.({ id: messageId, reaction });
      logEvent("local", "Reacción de mensaje actualizada.");
    },
    now() {
      return Date.now();
    },
    async updateMember() {
      publishLocalMember(false);
    },
    async close() {
      if (heartbeat) window.clearInterval(heartbeat);
      if (stateRequestFallbackTimer) window.clearTimeout(stateRequestFallbackTimer);
      if (messageHandler) channel?.removeEventListener("message", messageHandler);
      if (storageHandler) window.removeEventListener("storage", storageHandler);
      localStorage.removeItem(memberKey);
      await postLocalEvent(channel, storageKey, "member-left", { id: state.session.clientId }, relayPacket);
      relayReady = false;
      relaySource?.close();
      channel?.close();
    },
  };

  function requestLocalState() {
    void postLocalEvent(channel, storageKey, "state-request", null, relayPacket);
  }
}

function rememberPacket(seenPackets, packetId) {
  if (!packetId) return false;
  if (seenPackets.has(packetId)) return true;
  seenPackets.add(packetId);
  if (seenPackets.size > 1000) {
    seenPackets.delete(seenPackets.values().next().value);
  }
  return false;
}

function readLocalState(stateKey) {
  try {
    const value = JSON.parse(localStorage.getItem(stateKey) || "null");
    return value && typeof value === "object" ? value : null;
  } catch {
    try {
      localStorage.removeItem(stateKey);
    } catch {
      // El transporte sigue funcionando con BroadcastChannel o el puente local.
    }
    return null;
  }
}

function writeLocalState(stateKey, payload) {
  if (!payload || typeof payload !== "object") return;
  try {
    localStorage.setItem(stateKey, JSON.stringify(payload));
  } catch (error) {
    logEvent("local", `No se pudo guardar el estado de la sala: ${error.message || error}.`);
  }
}

function postLocalEvent(channel, storageKey, kind, payload, relayPacket = null) {
  const packet = {
    id: createRandomId(),
    kind,
    payload,
    from: state.session.clientId,
    createdAt: Date.now(),
  };
  channel?.postMessage(packet);
  const inlineAudioMessage = kind === "message"
    && String(payload?.audio?.url || "").startsWith("data:audio/");
  if (!channel || !inlineAudioMessage) {
    localStorage.setItem(storageKey, JSON.stringify(packet));
  }
  return relayPacket?.(packet) || Promise.resolve();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result || "")), { once: true });
    reader.addEventListener("error", () => reject(reader.error || new Error("No se pudo leer el audio.")), { once: true });
    reader.readAsDataURL(file);
  });
}

function postLocalMember(channel, storageKey, memberKey, requestRoster, relayPacket) {
  const member = writeLocalMember(memberKey);
  postLocalEvent(channel, storageKey, "member", {
    ...member,
    requestRoster,
  }, relayPacket);
  return member;
}

function writeLocalMember(memberKey) {
  const member = {
    id: state.session.clientId,
    name: getDisplayName(),
    lastSeenAt: Date.now(),
  };
  localStorage.setItem(memberKey, JSON.stringify(member));
  return member;
}

function rememberLocalMember(roomCode, member) {
  if (!member?.id) return;
  localStorage.setItem(localMemberKey(roomCode, member.id), JSON.stringify(member));
}

function removeLocalMember(roomCode, memberId) {
  if (!memberId) return;
  localStorage.removeItem(localMemberKey(roomCode, memberId));
}

function localMemberKey(roomCode, memberId) {
  return `cine-juntos:${roomCode}:member:${memberId}`;
}

function readLocalMembers(roomCode) {
  const prefix = `cine-juntos:${roomCode}:member:`;
  const now = Date.now();
  const members = {};
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;

    try {
      const member = JSON.parse(localStorage.getItem(key));
      if (now - member.lastSeenAt < STALE_MEMBER_TIMEOUT_MS) {
        members[member.id] = member;
      }
    } catch {
      localStorage.removeItem(key);
    }
  }
  return members;
}
