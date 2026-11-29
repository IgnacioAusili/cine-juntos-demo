import { dom } from "../../../core/dom.js";
import { state } from "../../../core/state.js";
import { isPinnedToBottom, queuePinnedChatScrollSync } from "../dock/chat-scroll-sync.js";
import { updateCharCounter } from "../composer/chat-spam-guard.js";
import { createForeignDocumentIcon } from "../../foreign-lucide-icon.js";
import { enableHorizontalWheelScroll } from "./horizontal-wheel-scroll.js";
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
    delete container.dataset.expandedType;
    delete container.dataset.expandedImageIndex;
    queuePinnedChatScrollSync(messagesContainer, isOverlay, wasPinnedToBottom);
    return;
  }

  container.hidden = false;
  const documentRef = container.ownerDocument;
  container.querySelectorAll("audio").forEach((audio) => audio.pause());
  const files = documentRef.createElement("div");
  files.className = "image-preview-container__files";
  container.replaceChildren(files);

  let expandedImageIndex = Number.parseInt(container.dataset.expandedImageIndex || "", 10);
  if (container.dataset.expandedType === "image" && !pendingImages[expandedImageIndex]) {
    delete container.dataset.expandedType;
    delete container.dataset.expandedImageIndex;
  }
  if (container.dataset.expandedType === "audio" && !pendingAudio) {
    delete container.dataset.expandedType;
  }
  const expandedType = container.dataset.expandedType || "";

  pendingImages.forEach((image, index) => {
    const item = documentRef.createElement("div");
    item.className = "image-preview-container__item image-preview-container__item--image";

    const trigger = documentRef.createElement("button");
    trigger.type = "button";
    trigger.className = "image-preview-container__image-trigger";
    trigger.dataset.previewImageIndex = String(index);
    trigger.setAttribute("aria-label", `Ampliar imagen adjunta ${index + 1}`);
    trigger.setAttribute("aria-expanded", String(expandedType === "image" && expandedImageIndex === index));
    trigger.setAttribute("aria-controls", getExpandedPreviewId(isOverlay));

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
    item.className = "image-preview-container__item image-preview-container__item--audio";

    const trigger = documentRef.createElement("button");
    trigger.type = "button";
    trigger.className = "image-preview-container__audio-trigger";
    trigger.dataset.previewAudio = "true";
    trigger.setAttribute("aria-label", `Abrir reproductor de ${pendingAudio.name}`);
    trigger.setAttribute("aria-expanded", String(expandedType === "audio"));
    trigger.setAttribute("aria-controls", getExpandedPreviewId(isOverlay));

    const audioIcon = documentRef.createElement("span");
    audioIcon.className = "image-preview-container__audio-icon";
    audioIcon.setAttribute("aria-hidden", "true");
    audioIcon.textContent = "♫";
    trigger.title = pendingAudio.name;
    trigger.append(audioIcon);
    item.append(
      trigger,
      createRemoveButton(documentRef, "Quitar audio adjunto", "data-remove-audio", "true"),
    );
    files.append(item);
  }

  enableHorizontalWheelScroll(files);

  if (expandedType === "image" || expandedType === "audio") {
    const expanded = createExpandedPendingPreview(documentRef, isOverlay, expandedType);
    if (expandedType === "image") {
      const imageIndex = Number.parseInt(container.dataset.expandedImageIndex || "0", 10);
      const image = documentRef.createElement("img");
      image.className = "image-preview-container__expanded-image";
      image.src = pendingImages[imageIndex];
      image.alt = `Imagen adjunta ${imageIndex + 1} ampliada`;
      expanded.append(image);
    } else {
      const audioName = documentRef.createElement("span");
      audioName.className = "image-preview-container__expanded-audio-name";
      audioName.textContent = pendingAudio.name;
      const audioContainer = documentRef.createElement("div");
      audioContainer.className = "image-preview-container__expanded-audio";
      const playerContainer = documentRef.createElement("div");
      playerContainer.className = "image-preview-container__expanded-player";
      const player = appendMessageAudio(playerContainer, {
        src: pendingAudio.previewUrl,
        name: pendingAudio.name,
        type: pendingAudio.type,
        size: pendingAudio.size,
        waveform: pendingAudio.waveform,
      });
      player?.classList.add("message__audio-player--composer-preview");
      audioContainer.append(audioName, playerContainer);
      expanded.append(audioContainer);
    }
    container.append(expanded);
  }

  hydrateImagePreviewIcons(container);

  container.querySelectorAll("[data-preview-image-index]").forEach((button) => {
    button.addEventListener("click", () => {
      toggleExpandedPendingPreview(
        isOverlay,
        "image",
        Number.parseInt(button.dataset.previewImageIndex || "0", 10),
        rerender,
      );
    });
  });

  container.querySelector("[data-preview-audio]")?.addEventListener("click", () => {
    toggleExpandedPendingPreview(isOverlay, "audio", null, rerender);
  });

  container.querySelector("[data-close-pending-preview]")?.addEventListener("click", () => {
    toggleExpandedPendingPreview(isOverlay, expandedType, expandedImageIndex, rerender);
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

function getExpandedPreviewId(isOverlay) {
  return isOverlay ? "overlayPendingMediaPreview" : "pendingMediaPreview";
}

function createExpandedPendingPreview(documentRef, isOverlay, type) {
  const expanded = documentRef.createElement("section");
  expanded.id = getExpandedPreviewId(isOverlay);
  expanded.className = `image-preview-container__expanded image-preview-container__expanded--${type}`;
  expanded.setAttribute("aria-label", type === "image" ? "Vista previa de imagen" : "Vista previa de audio");

  const header = documentRef.createElement("div");
  header.className = "image-preview-container__expanded-header";
  const label = documentRef.createElement("span");
  label.textContent = type === "image" ? "Vista previa de imagen" : "Vista previa de audio";

  const close = documentRef.createElement("button");
  close.type = "button";
  close.className = "image-preview-container__expanded-close";
  close.dataset.closePendingPreview = "true";
  close.setAttribute("aria-label", "Cerrar vista previa del adjunto");
  close.innerHTML = '<span data-lucide="x" aria-hidden="true"></span>';
  header.append(label, close);
  expanded.append(header);
  return expanded;
}

function toggleExpandedPendingPreview(isOverlay, type, imageIndex, rerender) {
  const container = isOverlay ? dom.overlayImagePreview : dom.imagePreview;
  if (!container) return;

  const isSameImage = type === "image"
    && container.dataset.expandedType === type
    && Number.parseInt(container.dataset.expandedImageIndex || "-1", 10) === imageIndex;
  const isSameAudio = type === "audio" && container.dataset.expandedType === type;
  if (isSameImage || isSameAudio) {
    delete container.dataset.expandedType;
    delete container.dataset.expandedImageIndex;
  } else {
    container.dataset.expandedType = type;
    if (type === "image") {
      container.dataset.expandedImageIndex = String(imageIndex ?? 0);
    } else {
      delete container.dataset.expandedImageIndex;
    }
  }
  rerender(isOverlay);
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
