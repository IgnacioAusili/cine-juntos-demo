import {
  FIREBASE_VERSION,
  getChatAudioMimeType,
  MAX_CHAT_AUDIO_SIZE_BYTES,
  STALE_MEMBER_TIMEOUT_MS,
} from "../core/utils.js";
import { state, makeMemberPayload, logEvent } from "../core/state.js";
import {
  MAX_ROOM_PARTICIPANTS,
  ROOM_PARTICIPANT_LIMIT_ENABLED,
} from "../core/anti-spam-config.js";

const INITIAL_CHAT_HISTORY_PAGE_SIZE = 8;
const CHAT_HISTORY_PAGE_SIZE = 12;

function getFirebaseAppName(config) {
  const fingerprint = `${config.apiKey}|${config.projectId}|${config.appId}`;
  let hash = 2166136261;
  for (let index = 0; index < fingerprint.length; index += 1) {
    hash = Math.imul(hash ^ fingerprint.charCodeAt(index), 16777619);
  }
  return `cine-juntos-${(hash >>> 0).toString(36)}`;
}

export async function createFirebaseTransport(roomCode, config) {
  const [appModule, authModule, dbModule] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-database.js`),
  ]);

  const appName = getFirebaseAppName(config);
  const app = appModule.getApps().find((existingApp) => existingApp.name === appName)
    || appModule.initializeApp(config, appName);
  const auth = authModule.getAuth(app);
  if (!auth.currentUser) {
    await auth.authStateReady?.();
  }
  if (!auth.currentUser) {
    await authModule.signInAnonymously(auth);
  }

  const db = dbModule.getDatabase(app);
  const roomPath = `rooms/${roomCode}`;
  const stateRef = dbModule.ref(db, `${roomPath}/state`);
  const messagesRef = dbModule.ref(db, `${roomPath}/messages`);
  const membersRef = dbModule.ref(db, `${roomPath}/members`);
  const memberRef = dbModule.ref(db, `${roomPath}/members/${state.session.clientId}`);
  const roomRef = dbModule.ref(db, roomPath);
  const serverTimeOffsetRef = dbModule.ref(db, ".info/serverTimeOffset");
  const unsubscribers = [];
  let heartbeat = null;
  let serverTimeOffset = 0;
  let lastMembers = {};
  let connectedHandlers = {};
  let roomDisconnectCleanupScheduled = false;
  let roomDisconnectTask = Promise.resolve();
  let closePromise = null;
  let closed = false;
  let historyCursor = null;

  const getActiveMembers = (members, now = Date.now() + serverTimeOffset) => {
    const activeMembers = {};
    Object.entries(members || {}).forEach(([memberId, member]) => {
      if (Number.isFinite(member?.lastSeenAt) && now - member.lastSeenAt >= STALE_MEMBER_TIMEOUT_MS) return;
      activeMembers[memberId] = member;
    });
    return activeMembers;
  };

  const configureRoomDisconnectCleanup = async (shouldSchedule) => {
    if (roomDisconnectCleanupScheduled === shouldSchedule) return;

    if (shouldSchedule) {
      await dbModule.onDisconnect(roomRef).remove();
    } else {
      await dbModule.onDisconnect(roomRef).cancel();
    }
    roomDisconnectCleanupScheduled = shouldSchedule;
  };

  const queueRoomDisconnectCleanup = (members) => {
    const shouldSchedule = Object.keys(members || {}).length === 1
      && Boolean(members[state.session.clientId]);

    roomDisconnectTask = roomDisconnectTask
      .then(() => {
        if (closed) return undefined;
        return configureRoomDisconnectCleanup(shouldSchedule);
      })
      .catch(() => {});
    return roomDisconnectTask;
  };

  const runRoomTransaction = async (update) => {
    // Firebase puede invocar el callback con null antes de hidratar un nodo
    // que no tiene un listener permanente. Mantener este listener durante la
    // transacción garantiza que la decisión se tome sobre el valor real.
    let unsubscribe = null;
    const firstSnapshot = new Promise((resolve, reject) => {
      unsubscribe = dbModule.onValue(roomRef, resolve, reject);
    });

    try {
      await firstSnapshot;
      return await dbModule.runTransaction(roomRef, update, { applyLocally: false });
    } finally {
      unsubscribe?.();
    }
  };

  const removeRoomIfEmpty = async () => {
    const result = await runRoomTransaction(
      (currentRoom) => {
        if (!currentRoom) return;

        // La transacción vuelve a comprobar members al momento de confirmar.
        // Así una entrada concurrente no puede quedar borrada por esta limpieza.
        if (Object.keys(currentRoom.members || {}).length > 0) return;
        return null;
      },
    );

    if (result.committed) {
      logEvent("firebase", "Sala vacia detectada. Limpiando datos residuales.");
    }
  };

  const cleanupOrphanedRoom = async () => {
    const roomSnapshot = await dbModule.get(roomRef).catch(() => null);
    if (!roomSnapshot?.exists()) return;

    const activeMembers = getActiveMembers(roomSnapshot.child("members").val());
    if (Object.keys(activeMembers).length > 0) return;

    const result = await runRoomTransaction(
      (currentRoom) => {
        if (!currentRoom) return;
        if (Object.keys(getActiveMembers(currentRoom.members)).length > 0) return;
        return null;
      },
    );

    if (result.committed) {
      logEvent("firebase", "Sala huerfana detectada al entrar. Limpiando datos residuales.");
    }
  };

  return {
    mode: "firebase",
    async connect(handlers) {
      connectedHandlers = handlers;
      const initialMessageIds = new Set();
      const pendingInitialMessages = new Map();
      let initialMessagesReady = false;
      const latestMessagesQuery = dbModule.query(
        messagesRef,
        dbModule.orderByKey(),
        dbModule.limitToLast(INITIAL_CHAT_HISTORY_PAGE_SIZE),
      );
      const deliverMessage = (snapshot, { animateSystemGroups = false, isHistory = false } = {}) => {
        const message = { id: snapshot.key, ...snapshot.val(), databaseKey: snapshot.key };
        return handlers.onMessage?.(message, { animateSystemGroups, isHistory });
      };
      const receiveAddedMessage = (snapshot) => {
        if (initialMessageIds.has(snapshot.key)) return;
        if (!initialMessagesReady) {
          pendingInitialMessages.set(snapshot.key, snapshot);
          return;
        }
        void deliverMessage(snapshot, {
          animateSystemGroups: document.visibilityState === "visible",
        });
      };
      let messageHistoryReady;
      try {
        const serverTimeOffsetSnapshot = await dbModule.get(serverTimeOffsetRef).catch(() => null);
        serverTimeOffset = Number(serverTimeOffsetSnapshot?.val()) || 0;
        await cleanupOrphanedRoom();

        // Registrar el historial después de limpiar una sala huérfana evita que
        // mensajes de una sesión anterior lleguen a pintarse en el reingreso.
        // Se registra antes de esperar la transacción de presencia.
        unsubscribers.push(dbModule.onChildAdded(latestMessagesQuery, receiveAddedMessage));
        unsubscribers.push(dbModule.onChildChanged(messagesRef, (snapshot) => {
          const message = snapshot.val() || {};
          handlers.onMessageUpdated?.({
            id: snapshot.key,
            ...message,
            databaseKey: snapshot.key,
            reactions: message.reactions || {},
          });
        }));
        messageHistoryReady = dbModule.get(latestMessagesQuery)
          .then(async (snapshot) => {
            const initialMessages = [];
            snapshot.forEach((child) => {
              initialMessageIds.add(child.key);
              initialMessages.push(child);
            });
            historyCursor = initialMessages[0]?.key || null;
            for (const child of initialMessages) {
              await deliverMessage(child, { isHistory: true });
            }
          })
          .catch(() => undefined)
          .then(async () => {
            initialMessagesReady = true;
            for (const [messageId, snapshot] of pendingInitialMessages) {
              if (initialMessageIds.has(messageId)) continue;
              await deliverMessage(snapshot, {
                animateSystemGroups: document.visibilityState === "visible",
              });
            }
            pendingInitialMessages.clear();
          });

        const joinResult = await dbModule.runTransaction(
          membersRef,
          (currentMembers) => {
            const members = getActiveMembers(currentMembers);
            const participantCount = Object.keys(members).length;
            if (
              ROOM_PARTICIPANT_LIMIT_ENABLED &&
              !members[state.session.clientId] &&
              participantCount >= MAX_ROOM_PARTICIPANTS
            ) {
              return;
            }
            return {
              ...members,
              [state.session.clientId]: makeMemberPayload(),
            };
          },
          { applyLocally: false },
        );

        if (!joinResult.committed) {
          const roomFullError = new Error("Sala completa.");
          roomFullError.code = "ROOM_FULL";
          throw roomFullError;
        }

        lastMembers = getActiveMembers(joinResult.snapshot?.val() || {});
        // Esperar esta operación es importante: si la pestaña se cierra justo
        // después de entrar, Firebase debe alcanzar a registrar la limpieza.
        await dbModule.onDisconnect(memberRef).remove();
        await configureRoomDisconnectCleanup(
          Object.keys(lastMembers).length === 1 && Boolean(lastMembers[state.session.clientId]),
        ).catch(() => {});
        await messageHistoryReady;
      } catch (error) {
        const wrapped = new Error(error?.message || "No se pudo escribir en members.");
        wrapped.code = error?.code || "FIREBASE_PERMISSION_DENIED";
        throw wrapped;
      }

      handlers.onConnection?.("firebase", "Firebase conectado");
      logEvent("firebase", "Sesion anonima conectada.");

      unsubscribers.push(
        dbModule.onValue(serverTimeOffsetRef, (snapshot) => {
          serverTimeOffset = Number(snapshot.val()) || 0;
          logEvent("firebase", `Offset de tiempo: ${Math.round(serverTimeOffset)} ms.`);
        }),
      );

      unsubscribers.push(
        dbModule.onValue(stateRef, (snapshot) => {
          if (snapshot.exists()) handlers.onState?.(snapshot.val());
        }),
      );

      const initialRoomState = await dbModule.get(stateRef).catch(() => null);
      if (initialRoomState?.exists()) handlers.onState?.(initialRoomState.val());

      unsubscribers.push(
        dbModule.onValue(membersRef, (snapshot) => {
          const val = snapshot.val() || {};
          const activeMembers = getActiveMembers(val);
          const staleMemberIds = [];
          const joinedMemberIds = Object.keys(activeMembers).filter((memberId) => (
            memberId !== state.session.clientId && !lastMembers[memberId]
          ));
          const stateRequestedMemberIds = Object.keys(activeMembers).filter((memberId) => (
            memberId !== state.session.clientId
            && Number.isFinite(activeMembers[memberId]?.stateRequestAt)
            && activeMembers[memberId].stateRequestAt !== lastMembers[memberId]?.stateRequestAt
          ));

          Object.keys(val).forEach((memberId) => {
            if (!activeMembers[memberId]) {
              staleMemberIds.push(memberId);
            }
          });

          staleMemberIds.forEach((memberId) => {
            dbModule.remove(dbModule.ref(db, `${roomPath}/members/${memberId}`)).catch(() => {});
          });

          lastMembers = activeMembers;
          void queueRoomDisconnectCleanup(activeMembers);
          if (!snapshot.exists() || Object.keys(activeMembers).length === 0) {
            void removeRoomIfEmpty().catch(() => {});
          }
          handlers.onMembers?.(activeMembers);
          joinedMemberIds.forEach((memberId) => handlers.onMemberJoined?.(memberId));
          stateRequestedMemberIds.forEach((memberId) => handlers.onStateRequested?.(memberId));
        }),
      );

      heartbeat = window.setInterval(() => {
        dbModule.set(memberRef, makeMemberPayload()).catch(() => {});
      }, 10000);
    },
    async loadOlderMessages(requestedPageSize = CHAT_HISTORY_PAGE_SIZE) {
      if (!historyCursor) return { messages: [], hasMore: false };
      const pageSize = Math.min(
        CHAT_HISTORY_PAGE_SIZE,
        Math.max(1, Math.floor(Number(requestedPageSize) || CHAT_HISTORY_PAGE_SIZE)),
      );
      const olderMessagesQuery = dbModule.query(
        messagesRef,
        dbModule.orderByKey(),
        dbModule.endBefore(historyCursor),
        dbModule.limitToLast(pageSize),
      );
      const snapshot = await dbModule.get(olderMessagesQuery);
      const messages = [];
      let nextHistoryCursor = null;
      snapshot.forEach((child) => {
        if (nextHistoryCursor === null) nextHistoryCursor = child.key;
        messages.push({ id: child.key, ...child.val(), databaseKey: child.key });
      });
      if (nextHistoryCursor !== null) historyCursor = nextHistoryCursor;
      return {
        messages,
        hasMore: messages.length === pageSize,
      };
    },
    async sendState(payload) {
      await dbModule.update(stateRef, {
        ...payload,
        serverTime: dbModule.serverTimestamp(),
      });
      logEvent("firebase", `Estado enviado: ${payload.action}.`);
    },
    async requestState() {
      await dbModule.update(memberRef, { stateRequestAt: Date.now() + serverTimeOffset });
      const snapshot = await dbModule.get(stateRef);
      if (snapshot.exists()) connectedHandlers.onState?.(snapshot.val());
    },
    async uploadAudio(file, messageId) {
      if (!config.storageBucket) {
        throw new Error("La configuración de Firebase no incluye Cloud Storage.");
      }
      if (!file || !Number.isFinite(file.size) || file.size <= 0) {
        throw new Error("El archivo de audio está vacío o no se pudo leer.");
      }
      if (file.size > MAX_CHAT_AUDIO_SIZE_BYTES) {
        throw new Error("El audio supera el límite de 10 MB.");
      }

      const contentType = getChatAudioMimeType(file);
      if (!contentType) throw new Error("El formato del audio no es compatible.");

      const storageModule = await import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-storage.js`);
      const storage = storageModule.getStorage(app);
      const audioRef = storageModule.ref(
        storage,
        `rooms/${roomCode}/audio/${state.session.clientId}/${messageId}`,
      );
      const upload = await storageModule.uploadBytes(audioRef, file, { contentType });
      return { url: await storageModule.getDownloadURL(upload.ref) };
    },
    async sendMessage(payload) {
      await dbModule.push(messagesRef, {
        ...payload,
        serverTime: dbModule.serverTimestamp(),
      });
      logEvent("firebase", "Mensaje enviado.");
    },
    async updateMessageReaction(message, emoji) {
      const messageId = message?.id;
      if (!messageId || typeof emoji !== "string" || !emoji) return;
      const userId = state.session.clientId;
      const reactionsRef = dbModule.ref(
        db,
        `${roomPath}/messages/${message.databaseKey || messageId}/reactions`,
      );
      await dbModule.runTransaction(reactionsRef, (current) => {
        const reactions = current && typeof current === "object" ? { ...current } : {};
        if (reactions[userId] === emoji) {
          delete reactions[userId];
        } else {
          reactions[userId] = emoji;
        }
        return Object.keys(reactions).length ? reactions : null;
      }, { applyLocally: false });
      logEvent("firebase", "Reacción de mensaje actualizada.");
    },
    now() {
      return Date.now() + serverTimeOffset;
    },
    async updateMember() {
      await dbModule.set(memberRef, makeMemberPayload());
    },
    close() {
      if (closePromise) return closePromise;

      const hasOtherMembers = Object.keys(lastMembers).some(
        (memberId) => memberId !== state.session.clientId,
      );
      closed = true;
      if (heartbeat) window.clearInterval(heartbeat);
      unsubscribers.forEach((unsubscribe) => unsubscribe());

      // Si había otro participante, no dejar una eliminación de sala pendiente
      // para nuestro desconectado. Si éramos el último, mantenerla para que
      // también cubra el cierre abrupto de la pestaña.
      roomDisconnectTask = roomDisconnectTask
        .then(() => configureRoomDisconnectCleanup(!hasOtherMembers))
        .catch(() => {});

      closePromise = roomDisconnectTask
        .then(() => dbModule.remove(memberRef))
        .then(() => removeRoomIfEmpty())
        .catch((error) => {
          console.warn("Error al verificar limpieza al salir:", error);
        });
      return closePromise;
    },
  };
}
