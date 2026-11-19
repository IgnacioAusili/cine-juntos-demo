let syncRoomLayout = () => {};

export function setResponsiveSessionLayoutSync(callback) {
  syncRoomLayout = typeof callback === "function" ? callback : () => {};
}

export function syncResponsiveSessionLayout() {
  syncRoomLayout();
}
