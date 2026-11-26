import { dom } from "../../../core/dom.js";
import { state, getDisplayName, getTransportNow, logEvent } from "../../../core/state.js";
import { getChatAudioMimeType, MAX_CHAT_AUDIO_SIZE_BYTES, replaceEmojiShortcodes } from "../../../core/utils.js";
import { createRandomId } from "../../../core/random-id.js";
import { setSyncStatus } from "../../session/session-ui.js";
import { markParticipantActive } from "../../presence/index.js";
import { clearReplyTarget, getReplyScope, getReplyTarget } from "../messages/chat-reply.js";
import { renderMessage } from "../messages/chat-render.js";
import { completeAutoOpenedChatResponse } from "../chat-layout.js";
import { focusChatInput } from "./chat-input-focus.js";
import { addPendingImageDataUrl, clearPendingImage, compressImageBase64, getImageSourceFingerprint } from "../messages/image-compress.js";
import { isMobileLayout, logMobileInteraction } from "./chat-input-debug.js";
import { normalizeEmojiShortcodesInput } from "./emoji-picker.js";
import { getMessageCharLimit, getSpamCooldownRemaining, registerMessageForSpamCheck, updateCharCounter, updateSpamCooldownButtons } from "./chat-spam-guard.js";
import { autoResizeMessageInput } from "./chat-input-layout.js";
import { getRichEditorTextLength } from "./chat-rich-editor.js";
import { getLeadingTimecodeSeconds } from "../messages/chat-timecode-links.js";
import { addPendingChatAudio, clearPendingChatAudio } from "../messages/chat-audio.js";
import { createAudioWaveform } from "../messages/audio-waveform.js";

const pendingSubmissions = new WeakSet();

export function sendMessage(text, attachedImage, attachedAudio = null, input = dom.messageInput, replyScopeOverride = null) {
  if (!state.session.activeRoom || !state.session.transport) {
    setSyncStatus("Primero entra a una sala.");
    logEvent("chat", "Mensaje no enviado: falta sala.");
    return false;
  }

  const videoEl = dom.videoPlayer;
  const isPlaying =
    videoEl &&
    !videoEl.paused &&
    !videoEl.ended &&
    Number.isFinite(videoEl.currentTime) &&
    videoEl.currentTime > 0;

  const replyScope = replyScopeOverride || getReplyScope(input);
  const replyTarget = getReplyTarget(replyScope);
  const message = {
    id: createRandomId(),
    from: state.session.clientId,
    name: getDisplayName(),
    text: replaceEmojiShortcodes(text || ""),
    image: Array.isArray(attachedImage) && attachedImage.length ? attachedImage[0] : attachedImage || null,
    images: Array.isArray(attachedImage) ? attachedImage.slice(0, 2) : attachedImage ? [attachedImage] : [],
    replyTo: replyTarget
      ? {
          id: replyTarget.id,
          from: replyTarget.from || null,
          name: replyTarget.name,
          system: Boolean(replyTarget.system),
          videoEvent: replyTarget.videoEvent ? { ...replyTarget.videoEvent } : null,
          text: replyTarget.text,
          quote: replyTarget.quote
            ? { ...replyTarget.quote }
            : null,
        }
      : null,
    createdAt: getTransportNow(),
  };

  if (isPlaying && getLeadingTimecodeSeconds(message.text) == null) {
    message.videoTimestamp = videoEl.currentTime;
  }

  markParticipantActive(state.session.clientId, message.name);
  if (attachedAudio) {
    setSyncStatus("Subiendo audio al chat…");
    return uploadAndSendAudio(message, attachedAudio, state.session.transport, replyScope);
  }

  state.session.transport.sendMessage(message).catch((error) => {
    console.error(error);
    logEvent("error", `No se pudo enviar mensaje: ${error.message || error}`);
    setSyncStatus("No se pudo enviar el mensaje.");
  });

  if (state.session.transport.mode === "local") renderMessage(message);
  if (replyTarget) clearReplyTarget(replyScope, replyTarget.id);
  logEvent("chat:send", `Mensaje de ${message.name}.`);
  return true;
}

async function uploadAndSendAudio(message, attachedAudio, transport, replyScope) {
  try {
    if (!attachedAudio.file || attachedAudio.size > MAX_CHAT_AUDIO_SIZE_BYTES) {
      throw new Error("El audio supera el límite de 10 MB.");
    }
    if (typeof transport.uploadAudio !== "function") {
      throw new Error("El almacenamiento de audio no está disponible para esta sala.");
    }

    const waveformPromise = attachedAudio.waveformPromise || createAudioWaveform(attachedAudio.file);
    const [uploadedAudio, waveform] = await Promise.all([
      transport.uploadAudio(attachedAudio.file, message.id),
      waveformPromise,
    ]);
    if (!uploadedAudio?.url) throw new Error("No se pudo guardar el audio.");
    message.audio = {
      url: uploadedAudio.url,
      name: attachedAudio.name,
      type: attachedAudio.type,
      size: attachedAudio.size,
    };
    if (waveform.length) message.audio.waveform = waveform;
    await transport.sendMessage(message);
  } catch (error) {
    console.error(error);
    logEvent("error", `No se pudo enviar el audio: ${error.message || error}`);
    setSyncStatus(error.message || "No se pudo enviar el audio.");
    return false;
  }

  if (transport.mode === "local") {
    try {
      renderMessage(message);
    } catch (error) {
      console.error(error);
      logEvent("error", `Audio enviado, pero no se pudo mostrar: ${error.message || error}`);
    }
  }
  if (message.replyTo) clearReplyTarget(replyScope, message.replyTo.id);
  logEvent("chat:send", `Audio enviado por ${message.name}.`);
  setSyncStatus("");
  return true;
}

export async function submitMessageFrom(input, {
  replyScopeOverride = null,
  isOverlay: overlayOverride = null,
  composerUi = null,
  focusInput = true,
} = {}) {
  if (pendingSubmissions.has(input)) return;
  const isOverlay = overlayOverride ?? (input === dom.overlayMessageInput);
  logMobileInteraction("submit:start", input, { isOverlay, triggerActiveElement: document.activeElement?.id || null });
  normalizeEmojiShortcodesInput(input);
  const text = input.value.trim();
  const submittedInputValue = input.value;
  const img = isOverlay ? state.chat.pendingOverlayImage : state.chat.pendingImage;
  const audio = isOverlay ? state.chat.pendingOverlayAudio : state.chat.pendingAudio;
  const hasImages = Array.isArray(img) ? img.length > 0 : Boolean(img);

  if (!text && !hasImages && !audio) {
    logMobileInteraction("submit:ignored-empty", input, { isOverlay });
    return;
  }

  const messageLength = input.isContentEditable ? getRichEditorTextLength(input) : input.value.length;
  if (messageLength >= getMessageCharLimit(input)) {
    const counter = composerUi?.counter || (isOverlay ? dom.overlayCharCounter : dom.mainCharCounter);
    if (counter) {
      counter.classList.add("char-counter--shake");
      window.setTimeout(() => counter.classList.remove("char-counter--shake"), 500);
    }
    return;
  }

  if (getSpamCooldownRemaining()) {
    updateSpamCooldownButtons();
    if (!isMobileLayout() && focusInput) focusChatInput(input);
    return;
  }

  if (
    state.session.activeRoom &&
    state.session.transport &&
    !registerMessageForSpamCheck(text, img, audio)
  ) {
    if (!isMobileLayout()) focusChatInput(input);
    return;
  }

  pendingSubmissions.add(input);
  let wasQueued;
  try {
    wasQueued = await sendMessage(text, img, audio, input, replyScopeOverride);
  } finally {
    pendingSubmissions.delete(input);
  }
  if (!wasQueued) {
    logMobileInteraction("submit:not-queued", input, { isOverlay });
    return;
  }

  if (input.value === submittedInputValue) input.value = "";
  updateCharCounter(input, isOverlay, composerUi || undefined);
  if (isOverlay) {
    clearPendingImage(true, img);
  } else {
    clearPendingImage(false, img);
  }
  clearPendingChatAudio(isOverlay, audio);
  completeAutoOpenedChatResponse(isOverlay);
  autoResizeMessageInput(input, {
    isOverlay,
    messagesContainer: composerUi?.messagesContainer,
    syncPinnedScroll: composerUi?.syncPinnedScroll,
  });
  if (!isMobileLayout() && focusInput) {
    focusChatInput(input);
    logMobileInteraction("submit:after-focus", input, { isOverlay });
  }
}

export function handlePasteEvent(event, isOverlay) {
  const items = event.clipboardData?.items;
  if (!items) return;
  const pending = isOverlay ? state.chat.pendingOverlayImage : state.chat.pendingImage;

  if (Array.isArray(pending) && pending.length >= 2) {
    if (Array.from(items).some((item) => item.type.indexOf("image") !== -1)) {
      event.preventDefault();
      return;
    }
  }

  for (const item of items) {
    if (item.type.indexOf("image") !== -1) {
      event.preventDefault();
      const file = item.getAsFile();
      if (file) addPendingImageFile(file, isOverlay);
      break;
    }
    const file = item.getAsFile();
    if (file && getChatAudioMimeType(file)) {
      event.preventDefault();
      addPendingChatAudio(file, isOverlay);
      break;
    }
  }
}

export function addPendingImageFile(file, isOverlay) {
  const imageType = getImageType(file);
  if (!imageType) return false;
  const currentImages = isOverlay ? state.chat.pendingOverlayImage : state.chat.pendingImage;
  if (currentImages.length >= 2) return false;

  const reader = new FileReader();
  reader.onload = (loadEvent) => {
    const rawBase64 = String(loadEvent.target?.result || "");
    const sourceFingerprint = getImageSourceFingerprint(rawBase64);
    const commitImage = (image) => {
      addPendingImageDataUrl(isOverlay, image, sourceFingerprint);
    };

    if (imageType === "image/gif") {
      commitImage(rawBase64);
      return;
    }
    compressImageBase64(rawBase64, 800, 800, 0.7, commitImage);
  };
  reader.readAsDataURL(file.type === imageType ? file : new Blob([file], { type: imageType }));
  return true;
}

function getImageType(file) {
  if (file?.type?.toLowerCase().startsWith("image/")) return file.type.toLowerCase();
  const extension = String(file?.name || "").split(".").pop()?.toLowerCase();
  const knownTypes = {
    avif: "image/avif",
    bmp: "image/bmp",
    gif: "image/gif",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    png: "image/png",
    svg: "image/svg+xml",
    webp: "image/webp",
  };
  return knownTypes[extension] || "";
}
