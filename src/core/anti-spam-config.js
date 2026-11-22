// Interruptores de protecciones del lado del cliente.
// Se leen al cargar los módulos; cambiar este archivo requiere recargar la página.
// Estos controles mejoran el uso normal, pero no sustituyen las reglas del servidor.

// Chat: repetición y frecuencia de mensajes e imágenes.
export const CHAT_DUPLICATE_MESSAGE_GUARD_ENABLED = true;
export const SAME_MESSAGE_LIMIT = 4;
export const SAME_MESSAGE_WINDOW_MS = 2500;
export const CHAT_MESSAGE_RATE_LIMIT_ENABLED = true;
export const RAPID_MESSAGE_LIMIT = 5;
export const RAPID_MESSAGE_WINDOW_MS = 1000;
export const TEXT_SPAM_COOLDOWN_MS = 15000;
export const CHAT_DUPLICATE_IMAGE_GUARD_ENABLED = true;
export const IMAGE_FINGERPRINT_CACHE_LIMIT = 100;
export const CHAT_IMAGE_RATE_LIMIT_ENABLED = true;
export const IMAGE_RAPID_LIMIT = 4;
export const IMAGE_RAPID_WINDOW_MS = 2500;
export const IMAGE_SPAM_COOLDOWN_MS = 30000;

// Perfil y entrada a salas.
export const NAME_CHANGE_LIMIT_ENABLED = true;
export const NAME_CHANGE_LIMIT = 5;
export const ROOM_CREATION_RATE_LIMIT_ENABLED = true;
export const ROOM_CREATE_ATTEMPT_LIMIT = 5;
export const ROOM_CREATE_ATTEMPT_WINDOW_MS = 60 * 1000;
export const ROOM_PARTICIPANT_LIMIT_ENABLED = true;
export const MAX_ROOM_PARTICIPANTS = 8;

// Publicación de estado y controles del reproductor.
export const PLAYER_STATE_SEND_THROTTLE_ENABLED = true;
export const PLAYER_STATE_SEND_THROTTLE_MS = 650;
export const PLAYER_PLAYBACK_ACTION_THROTTLE_ENABLED = true;
export const PLAYER_PLAYBACK_ACTION_THROTTLE_MS = 650;
export const PLAYER_RATE_ACTION_THROTTLE_ENABLED = true;
export const PLAYER_RATE_ACTION_THROTTLE_MS = 650;
export const PLAYER_RATE_CONTROL_COOLDOWN_ENABLED = true;
export const PLAYER_RATE_CONTROL_BURST_WINDOW_MS = 1000;
export const PLAYER_RATE_CONTROL_BURST_LIMIT = 3;
export const PLAYER_RATE_CONTROL_COOLDOWN_MS = 30000;
export const VIDEO_LOAD_COOLDOWN_ENABLED = true;
export const VIDEO_LOAD_COOLDOWN_MS = 3000;
