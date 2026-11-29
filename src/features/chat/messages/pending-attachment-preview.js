import { dom } from "../../../core/dom.js";
import { state } from "../../../core/state.js";
import { isPinnedToBottom, queuePinnedChatScrollSync } from "../dock/chat-scroll-sync.js";
import { updateCharCounter } from "../composer/chat-spam-guard.js";
import { createForeignDocumentIcon } from "../../foreign-lucide-icon.js";
import { enableHorizontalWheelScroll } from "./horizontal-wheel-scroll.js";
import { openLightboxForImage } from "./image-lightbox.js";
import { openAudioLightbox } from "./audio-lightbox.js";
import { appendMessageAudio } from "./message-audio-player.js";

export function renderPendingAttachmentPreview(isOverlay, onRemoveImage, rerender) {
  const container = isOverlay ? dom.overlayImagePreview : dom.imagePreview;
  const images = isOverlay ? state.chat.pendingOverlayImage : state.chat.pendingImage;
  const pendingAudio = isOverlay ? state.chat.pendingOverlayAudio : state.chat.pendingAudio;
  const messagesContainer = isOverlay ? dom.overlayMessages : dom.messages;
  const wasPinnedToBottom = isPinnedToBottom(messagesContainer);
  const input = isOverlay ? dom.overlayMessageInput : dom.messageInput;

  if (input) updateCharCounter(input, isOverlay);

  if (!container) return;
  const pendingImages = Array.isArray(images) ? images.slice(0, 2) : [];
  if (!pendingImages.length && !pendingAudio) {
    container.hidden = true;
    container.querySelectorAll("audio").forEach((audio) => audio.pause());
    container.replaceChildren();
    queuePinnedChatScrollSync(messagesContainer, isOverlay, wasPinnedToBottom);
    return;
  }

  container.hidden = false;
  const documentRef = container.ownerDocument;
  container.querySelectorAll("audio").forEach((audio) => audio.pause());
  const files = documentRef.createElement("div");
  files.className = "image-preview-container__files";
  container.replaceChildren(files);

  pendingImages.forEach((image, index) => {
    const item = documentRef.createElement("div");
    item.className = "image-preview-container__item image-preview-container__item--image";

    const trigger = documentRef.createElement("button");
    trigger.type = "button";
    trigger.className = "image-preview-container__image-trigger";
    trigger.dataset.previewImageIndex = String(index);
    trigger.setAttribute("aria-label", `Ver imagen adjunta ${index + 1}`);
    trigger.setAttribute("aria-haspopup", "dialog");

    const thumbnail = documentRef.createElement("img");
    thumbnail.className = "message__media";
    thumbnail.src = image;
    thumbnail.alt = `Vista previa de imagen adjunta ${index + 1}`;
    trigger.append(thumbnail);
    item.append(
      trigger,
      createRemoveButton(documentRef, `Quitar imagen ${index + 1}`, "data-image-index", index),
    );
    files.append(item);
  });

  if (pendingAudio) {
    const item = documentRef.createElement("div");
    item.className = "image-preview-container__item image-preview-container__item--audio image-preview-container__audio-item";

    const trigger = documentRef.createElement("button");
    trigger.type = "button";
    trigger.className = "image-preview-container__audio-trigger";
    trigger.dataset.previewAudio = "true";
    trigger.setAttribute("aria-label", `Abrir reproductor de ${pendingAudio.name}`);
    trigger.title = pendingAudio.name;
    const audioIcon = documentRef.createElement("span");
    audioIcon.setAttribute("aria-hidden", "true");
    audioIcon.textContent = "♫";
    trigger.append(audioIcon);
    item.append(trigger);

    const player = appendMessageAudio(item, {
      src: pendingAudio.previewUrl,
      name: pendingAudio.name,
      type: pendingAudio.type,
      size: pendingAudio.size,
      waveform: pendingAudio.waveform,
    });
    player?.classList.add("message__audio-player--composer-preview");
    item.append(createRemoveButton(documentRef, "Quitar audio adjunto", "data-remove-audio", "true"));
    files.append(item);
  }

  enableHorizontalWheelScroll(files);

  hydrateImagePreviewIcons(container);

  container.querySelectorAll("[data-preview-image-index]").forEach((button) => {
    button.addEventListener("click", () => {
      const imageIndex = Number.parseInt(button.dataset.previewImageIndex || "0", 10);
      openLightboxForImage({
        src: pendingImages[imageIndex],
        alt: `Imagen adjunta ${imageIndex + 1}`,
        trigger: button,
      });
    });
  });

  container.querySelectorAll("[data-preview-audio]").forEach((button) => {
    button.addEventListener("click", () => {
      const player = button.closest(".image-preview-container__item--audio")
        ?.querySelector(".message__audio-player--composer-preview");
      openAudioLightbox(player, { returnFocusTarget: button });
    });
  });

  container.querySelectorAll("[data-image-index]").forEach((button) => {
    button.addEventListener("click", () => {
      onRemoveImage(isOverlay, Number.parseInt(button.dataset.imageIndex || "0", 10));
    });
  });

  container.querySelector("[data-remove-audio]")?.addEventListener("click", () => {
    const stateKey = isOverlay ? "pendingOverlayAudio" : "pendingAudio";
    const audio = state.chat[stateKey];
    container.querySelectorAll("audio").forEach((element) => element.pause());
    if (audio?.previewUrl) URL.revokeObjectURL(audio.previewUrl);
    state.chat[stateKey] = null;
    rerender(isOverlay);
  });

  queuePinnedChatScrollSync(messagesContainer, isOverlay, wasPinnedToBottom);
}

function createRemoveButton(documentRef, label, dataAttribute, index) {
  const button = documentRef.createElement("button");
  button.type = "button";
  button.className = "image-preview-container__remove-button";
  button.setAttribute(dataAttribute, String(index));
  button.setAttribute("aria-label", label);
  const icon = documentRef.createElement("span");
  icon.setAttribute("data-lucide", "x");
  icon.setAttribute("aria-hidden", "true");
  button.append(icon);
  return button;
}

function hydrateImagePreviewIcons(container) {
  if (container.ownerDocument === document) {
    window.lucide?.createIcons();
    return;
  }

  container.querySelectorAll("[data-lucide]").forEach((placeholder) => {
    placeholder.replaceWith(
      createForeignDocumentIcon(
        container.ownerDocument,
        placeholder.getAttribute("data-lucide"),
      ),
    );
  });
}
