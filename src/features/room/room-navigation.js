let roomOperationId = 0;

export function beginRoomOperation() {
  roomOperationId += 1;
  return roomOperationId;
}

export function invalidateRoomOperation() {
  roomOperationId += 1;
  return roomOperationId;
}

export function isRoomOperationCurrent(operationId) {
  return operationId === roomOperationId;
}

export function updateUrlRoom(roomCode, transportMode) {
  const url = new URL(window.location.href);
  url.searchParams.set("room", roomCode);
  if (transportMode === "local") {
    const offlineMode = url.searchParams.get("offline");
    url.searchParams.set("offline", offlineMode === "2" ? "2" : "1");
  }
  else url.searchParams.delete("offline");
  window.history.replaceState({}, "", url);
}

export function clearUrlRoom() {
  const url = new URL(window.location.href);
  url.searchParams.delete("room");
  url.searchParams.delete("offline");
  window.history.replaceState({}, "", url);
}
