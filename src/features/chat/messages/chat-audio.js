import { state, logEvent } from "../../../core/state.js";
import { getChatAudioMimeType, MAX_CHAT_AUDIO_SIZE_BYTES } from "../../../core/utils.js";
import { setSyncStatus } from "../../session/session-ui.js";
import { renderImagePreview } from "./image-compress.js";
import { createAudioWaveform } from "./audio-waveform.js";
import { updateMessageAudioWaveform } from "./message-audio-player.js";

export function addPendingChatAudio(file, isOverlay) {
  const mimeType = getChatAudioMimeType(file);
  if (!mimeType) {
    setSyncStatus("Ese archivo no parece ser un audio compatible.");
    return false;
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    setSyncStatus("El audio está vacío o no se pudo leer.");
    return false;
  }
  if (file.size > MAX_CHAT_AUDIO_SIZE_BYTES) {
    setSyncStatus("El audio supera el límite de 10 MB.");
    return false;
  }

  const stateKey = isOverlay ? "pendingOverlayAudio" : "pendingAudio";
  const previousAudio = state.chat[stateKey];
  pausePendingAudioPreview(isOverlay);
  if (previousAudio?.previewUrl) URL.revokeObjectURL(previousAudio.previewUrl);

  const pendingAudio = {
    file,
    name: String(file.name || "Audio").slice(0, 160),
    size: file.size,
    type: mimeType,
    previewUrl: URL.createObjectURL(file),
    waveform: [],
  };
  pendingAudio.waveformPromise = createAudioWaveform(file)
    .then((waveform) => {
      pendingAudio.waveform = waveform;
      if (state.chat[stateKey] === pendingAudio && waveform.length) {
        const preview = isOverlay ? document.querySelector("#overlayImagePreview") : document.querySelector("#imagePreview");
        const player = preview?.querySelector(".image-preview-container__audio-item .message__audio-player");
        updateMessageAudioWaveform(player, waveform);
      }
      return waveform;
    })
    .catch(() => []);
  state.chat[stateKey] = pendingAudio;
  renderImagePreview(isOverlay);
  setSyncStatus("");
  logEvent("chat:audio", `Audio adjunto (${Math.ceil(file.size / 1024)} KB).`);
  return true;
}

export function clearPendingChatAudio(isOverlay, expectedAudio = null) {
  const stateKey = isOverlay ? "pendingOverlayAudio" : "pendingAudio";
  const currentAudio = state.chat[stateKey];
  if (expectedAudio && currentAudio !== expectedAudio) return false;

  pausePendingAudioPreview(isOverlay);
  if (currentAudio?.previewUrl) URL.revokeObjectURL(currentAudio.previewUrl);
  state.chat[stateKey] = null;
  renderImagePreview(isOverlay);
  return true;
}

function pausePendingAudioPreview(isOverlay) {
  const preview = isOverlay ? document.querySelector("#overlayImagePreview") : document.querySelector("#imagePreview");
  preview?.querySelectorAll("audio").forEach((audio) => audio.pause());
}
