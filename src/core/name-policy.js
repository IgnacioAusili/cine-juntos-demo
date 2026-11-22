// Reglas compartidas para el nombre visible.
export const DISPLAY_NAME_MIN_LENGTH = 3;
export const DISPLAY_NAME_MAX_LENGTH = 20;

export function normalizeDisplayName(value) {
  return String(value || "").trim().slice(0, DISPLAY_NAME_MAX_LENGTH);
}
