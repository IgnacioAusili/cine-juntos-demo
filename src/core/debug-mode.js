// Cambiar a true para habilitar las rutas de prueba y las herramientas de diagnóstico.
export const DEBUG_MODE = false;

export function isDebugMode() {
  return DEBUG_MODE;
}

export function isMobileKeyboardDiagnosticsEnabled() {
  if (!isDebugMode()) return false;
  return new URLSearchParams(window.location.search).get("mobileKeyboardDebug") === "1";
}

export function initializeDebugMode() {
  document.documentElement.dataset.debugMode = String(DEBUG_MODE);
  return DEBUG_MODE;
}
