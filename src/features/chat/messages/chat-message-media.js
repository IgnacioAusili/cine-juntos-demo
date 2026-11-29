import { enableHorizontalWheelScroll } from "./horizontal-wheel-scroll.js";
import { prepareAlphaTrimPreview } from "./image-alpha-preview.js";
import { REMOTE_AUDIO_EXTENSIONS, REMOTE_IMAGE_EXTENSIONS, REMOTE_VIDEO_EXTENSIONS } from "../../../core/utils.js";

export function getRenderableMessageImages(message, messageText = "") {
  const images = Array.isArray(message?.images)
    ? message.images.filter(Boolean)
    : message?.image
      ? [message.image]
      : [];
  if (images.length) return images;
  if (isStandaloneImageText(messageText)) return [messageText.trim()];
  if (getStandaloneRemoteMediaKind(messageText) === "image") {
    return [getStandaloneLinkUrl(String(messageText).trim())];
  }
  return [];
}

export function isStandaloneImageText(text) {
  const trimmed = String(text || "").trim();
  return trimmed.startsWith("data:image/") && trimmed.includes("base64,");
}

export function getStandaloneRemoteMediaKind(value) {
  const text = String(value || "").trim();
  if (!text) return "";

  const mediaUrl = getStandaloneLinkUrl(text);
  if (!mediaUrl) return "";

  let url;
  try {
    url = new URL(mediaUrl);
  } catch {
    return "";
  }

  if (!['http:', 'https:'].includes(url.protocol) || isLocalHostname(url.hostname)) return "";
  const path = url.pathname.toLowerCase();
  if (REMOTE_IMAGE_EXTENSIONS.some((extension) => path.endsWith(extension))) return "image";
  if (REMOTE_VIDEO_EXTENSIONS.some((extension) => path.endsWith(extension))) return "video";
  if (REMOTE_AUDIO_EXTENSIONS.some((extension) => path.endsWith(extension))) return "audio";
  return "";
}

export function getStandaloneLinkUrl(text) {
  const match = text.match(/^\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)$/i);
  if (!match) return text;

  try {
    const labelUrl = new URL(match[1]).href;
    const destinationUrl = new URL(match[2]).href;
    return labelUrl === destinationUrl ? destinationUrl : "";
  } catch {
    return "";
  }
}

export function applyEmbeddedImageDimensions(image, imageUrl) {
  const dimensions = getEmbeddedImageDimensions(imageUrl);
  if (!image || !dimensions) return false;
  image.width = dimensions.width;
  image.height = dimensions.height;
  return true;
}

function getEmbeddedImageDimensions(imageUrl) {
  const match = /^data:image\/(png|gif|jpe?g|webp);base64,([a-z\d+/=\s]+)$/i.exec(String(imageUrl || ""));
  if (!match) return null;

  const encoded = match[2].replace(/\s/g, "");
  const sampleLength = Math.min(encoded.length, 262144);
  let bytes;
  try {
    bytes = atob(encoded.slice(0, sampleLength - (sampleLength % 4)));
  } catch {
    return null;
  }
  const byteAt = (index) => bytes.charCodeAt(index);
  const type = match[1].toLowerCase();

  if (type === "png" && bytes.length >= 24) {
    return validImageDimensions(readBigEndian32(byteAt, 16), readBigEndian32(byteAt, 20));
  }
  if (type === "gif" && bytes.length >= 10) {
    return validImageDimensions(byteAt(6) | (byteAt(7) << 8), byteAt(8) | (byteAt(9) << 8));
  }
  if (type === "webp") return getWebpDimensions(bytes, byteAt);
  if (type === "jpg" || type === "jpeg") return getJpegDimensions(bytes, byteAt);
  return null;
}

function getWebpDimensions(bytes, byteAt) {
  if (bytes.length < 30 || bytes.slice(0, 4) !== "RIFF" || bytes.slice(8, 12) !== "WEBP") return null;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunk = bytes.slice(offset, offset + 4);
    const data = offset + 8;
    if (chunk === "VP8X" && data + 10 <= bytes.length) {
      const width = 1 + byteAt(data + 4) + (byteAt(data + 5) << 8) + (byteAt(data + 6) << 16);
      const height = 1 + byteAt(data + 7) + (byteAt(data + 8) << 8) + (byteAt(data + 9) << 16);
      return validImageDimensions(width, height);
    }
    if (chunk === "VP8L" && data + 5 <= bytes.length && byteAt(data) === 0x2f) {
      const width = 1 + byteAt(data + 1) + ((byteAt(data + 2) & 0x3f) << 8);
      const height = 1 + (byteAt(data + 2) >> 6) + (byteAt(data + 3) << 2) + ((byteAt(data + 4) & 0x0f) << 10);
      return validImageDimensions(width, height);
    }
    if (chunk === "VP8 " && data + 10 <= bytes.length) {
      const width = (byteAt(data + 6) | (byteAt(data + 7) << 8)) & 0x3fff;
      const height = (byteAt(data + 8) | (byteAt(data + 9) << 8)) & 0x3fff;
      return validImageDimensions(width, height);
    }

    const chunkLength = byteAt(offset + 4)
      | (byteAt(offset + 5) << 8)
      | (byteAt(offset + 6) << 16)
      | (byteAt(offset + 7) << 24);
    if (chunkLength < 0) return null;
    offset = data + chunkLength + (chunkLength % 2);
  }
  return null;
}

function getJpegDimensions(bytes, byteAt) {
  if (bytes.length < 4 || byteAt(0) !== 0xff || byteAt(1) !== 0xd8) return null;
  const startOfFrameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;

  while (offset + 3 < bytes.length) {
    if (byteAt(offset) !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && byteAt(offset) === 0xff) offset += 1;
    const marker = byteAt(offset++);
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    const segmentLength = (byteAt(offset) << 8) | byteAt(offset + 1);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;
    if (startOfFrameMarkers.has(marker) && segmentLength >= 7) {
      const height = (byteAt(offset + 3) << 8) | byteAt(offset + 4);
      const width = (byteAt(offset + 5) << 8) | byteAt(offset + 6);
      return validImageDimensions(width, height);
    }
    offset += segmentLength;
  }
  return null;
}

function readBigEndian32(byteAt, offset) {
  return byteAt(offset) * 0x1000000
    + (byteAt(offset + 1) << 16)
    + (byteAt(offset + 2) << 8)
    + byteAt(offset + 3);
}

function validImageDimensions(width, height) {
  return Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0
    ? { width, height }
    : null;
}

function isLocalHostname(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (!host || host === "localhost" || host === "0.0.0.0" || host === "::1") return true;
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host) || /^169\.254\./.test(host)) return true;
  return false;
}

export function appendMessageMedia(container, images, isStandalone = false) {
  if (!container || !Array.isArray(images) || !images.length) return null;
  const shell = document.createElement("div");
  shell.className = "message__media-strip-shell";

  const strip = document.createElement("div");
  strip.className = 'message__media-strip';
  if (isStandalone) strip.classList.add('message__media-strip--standalone');
  if (images.length > 1) strip.classList.add('message__media-strip--multiple');

  const pendingImages = [];
  for (const imageUrl of images.slice(0, 2)) {
    const link = document.createElement("a");
    link.className = 'message__media-link';
    link.href = imageUrl;
    link.target = "_blank";
    link.rel = "noreferrer";

    const imgElement = document.createElement("img");
    imgElement.className = 'message__media';
    applyEmbeddedImageDimensions(imgElement, imageUrl);
    imgElement.alt = "Imagen adjunta";
    imgElement.loading = "lazy";
    imgElement.referrerPolicy = "no-referrer";
    imgElement.addEventListener("error", () => {
      link.className = "message__link message__link--truncated";
      link.replaceChildren();
      link.textContent = imageUrl;

      const mediaStrip = link.closest(".message__media-strip");
      const shellElement = mediaStrip?.closest(".message__media-strip-shell");
      if (!mediaStrip || !shellElement) return;
      if (mediaStrip.querySelector(":scope > .message__media-link > .message__media")) return;

      const fallbackLinks = [...mediaStrip.querySelectorAll(":scope > .message__link--truncated")];
      if (fallbackLinks.length) shellElement.replaceWith(...fallbackLinks);
    }, { once: true });

    link.append(imgElement);
    strip.append(link);
    pendingImages.push({ image: imgElement, url: imageUrl });
  }

  const scrollbar = document.createElement("div");
  scrollbar.className = "composer-scrollbar composer-scrollbar--horizontal";
  scrollbar.setAttribute("aria-hidden", "true");
  const thumb = document.createElement("div");
  thumb.className = "composer-scrollbar__thumb";
  scrollbar.append(thumb);

  shell.append(strip, scrollbar);
  container.append(shell);
  strip.querySelectorAll(":scope > .message__media-link > .message__media").forEach((image) => {
    prepareAlphaTrimPreview(image, image.closest(".message__media-link"));
  });
  enableHorizontalWheelScroll(strip, shell);
  pendingImages.forEach(({ image, url }) => {
    image.src = url;
  });
  return strip;
}
