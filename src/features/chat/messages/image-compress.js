import { state } from "../../../core/state.js";
import { hashImageFingerprint } from "../composer/chat-spam-guard.js";
import { renderPendingAttachmentPreview } from "./pending-attachment-preview.js";

const pendingImageFingerprints = {
  main: [],
  overlay: [],
};
export function getImageSourceFingerprint(image) {
  const value = String(image || "").trim();
  if (!value) return "";

  const base64Match = value.match(/^data:image\/[\w.+-]+;base64,([\s\S]*)$/i);
  if (base64Match) return `data:${hashImageFingerprint(base64Match[1])}`;
  return `url:${value}`;
}

export function addPendingImageDataUrl(isOverlay, image, sourceFingerprint = getImageSourceFingerprint(image)) {
  const images = isOverlay ? state.chat.pendingOverlayImage : state.chat.pendingImage;
  const nextImages = Array.isArray(images) ? images.slice(0, 2) : [];
  if (nextImages.length >= 2) return false;

  const imageFingerprint = hashImageFingerprint(image);
  const imageFingerprints = pendingImageFingerprints[isOverlay ? "overlay" : "main"];
  const duplicate = nextImages.some((existing, index) => {
    const existingFingerprints = imageFingerprints[index];
    const existingSourceFingerprint = existingFingerprints?.source || getImageSourceFingerprint(existing);
    const existingImageFingerprint = existingFingerprints?.compressed || hashImageFingerprint(existing);
    return existing === image
      || (sourceFingerprint && existingSourceFingerprint === sourceFingerprint)
      || (imageFingerprint && existingImageFingerprint === imageFingerprint);
  });
  if (duplicate) return false;

  nextImages.push(image);
  imageFingerprints.push({ source: sourceFingerprint, compressed: imageFingerprint });
  if (isOverlay) {
    state.chat.pendingOverlayImage = nextImages;
  } else {
    state.chat.pendingImage = nextImages;
  }
  renderImagePreview(isOverlay);
  return true;
}

export function compressImageBase64(base64Str, maxWidth, maxHeight, quality, callback) {
  const img = new Image();
  img.src = base64Str;
  img.onload = () => {
    let width = img.width;
    let height = img.height;

    if (width > height) {
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
    } else if (height > maxHeight) {
      width = Math.round((width * maxHeight) / height);
      height = maxHeight;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, width, height);

    const pixels = ctx.getImageData(0, 0, width, height).data;
    let hasTransparency = false;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] < 255) {
        hasTransparency = true;
        break;
      }
    }

    const compressedDataUrl = canvas.toDataURL(
      hasTransparency ? "image/webp" : "image/jpeg",
      quality,
    );
    callback(compressedDataUrl);
  };
}

export function renderImagePreview(isOverlay) {
  renderPendingAttachmentPreview(isOverlay, removePendingImage, renderImagePreview);
}

export function clearPendingImage(isOverlay, expectedImages = null) {
  const stateKey = isOverlay ? "pendingOverlayImage" : "pendingImage";
  const fingerprintKey = isOverlay ? "overlay" : "main";
  if (expectedImages === null) {
    state.chat[stateKey] = [];
    pendingImageFingerprints[fingerprintKey] = [];
  } else {
    const sentImages = Array.isArray(expectedImages)
      ? expectedImages.filter(Boolean)
      : expectedImages
        ? [expectedImages]
        : [];
    const currentImages = state.chat[stateKey];
    const retainedImages = currentImages.filter((image) => !sentImages.includes(image));
    pendingImageFingerprints[fingerprintKey] = pendingImageFingerprints[fingerprintKey]
      .filter((_, index) => !sentImages.includes(currentImages[index]));
    state.chat[stateKey] = retainedImages;
  }
  renderImagePreview(isOverlay);
}

function removePendingImage(isOverlay, index) {
  const nextImages = (isOverlay ? state.chat.pendingOverlayImage : state.chat.pendingImage).slice();
  if (index >= 0 && index < nextImages.length) {
    nextImages.splice(index, 1);
    pendingImageFingerprints[isOverlay ? "overlay" : "main"].splice(index, 1);
  }

  if (isOverlay) {
    state.chat.pendingOverlayImage = nextImages;
  } else {
    state.chat.pendingImage = nextImages;
  }

  renderImagePreview(isOverlay);
}
