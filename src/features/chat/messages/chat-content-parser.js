import {
  CHAT_VIDEO_PREVIEW_MAX_SECONDS,
  REMOTE_IMAGE_EXTENSIONS,
  REMOTE_VIDEO_EXTENSIONS,
} from "../../../core/utils.js";
import { appendInlineFormatting, appendRemoteImage, hasInlineFormatting } from "./chat-inline-formatting.js";
import { appendTextWithTimecodes } from "./chat-timecode-links.js";
import { isEmojiOnlyText } from "../system-messages/chat-system-message-text.js";

const LONG_UNBROKEN_TOKEN_MIN_GRAPHEMES = 12;

export function appendMessageContent(container, text) {
  const trimmedText = String(text || "").trim();

  if (trimmedText.startsWith("data:image/") && trimmedText.includes("base64,")) {
    const link = document.createElement("a");
    link.className = 'message__media-link';
    link.href = trimmedText;
    link.target = "_blank";

    const img = document.createElement("img");
    img.className = 'message__media';
    img.alt = "Imagen base64";
    img.loading = "lazy";
    img.addEventListener("error", () => {
      link.className = "message__link message__link--truncated";
      link.replaceChildren();
      link.textContent = trimmedText;
    }, { once: true });

    link.append(img);
    container.append(link);
    img.src = trimmedText;
    return;
  }

  if (hasInlineFormatting(trimmedText)) {
    const textNode = document.createElement("div");
    textNode.className = "message__text";
    appendInlineFormatting(textNode, trimmedText, appendRichTextSegment);
    container.append(textNode);
    return;
  }

  const firstUrl = findFirstUrl(text);
  const explicitImageUrl = parseExplicitImageUrl(text);
  const imageUrl = explicitImageUrl || (firstUrl && isRemoteImageUrl(firstUrl) ? firstUrl : "");
  const videoUrl = firstUrl && isRemoteVideoUrl(firstUrl) ? firstUrl : "";

  if (!firstUrl) {
    const textNode = document.createElement("div");
    const isEmojiOnly = isEmojiOnlyText(trimmedText);
    textNode.className = `message__text${isEmojiOnly ? ' message__text--emoji' : ""}`;
    appendEmojiAwareText(textNode, trimmedText);
    container.append(textNode);
    if (isEmojiOnly) {
      container.classList.add('message__content--emoji');
      container.parentElement?.classList.add('message__bubble--emoji');
    }
    return;
  }

  const textWithoutUrl = trimmedText.replace(firstUrl, "").trim();
  if (textWithoutUrl) {
    const textNode = document.createElement("div");
    const isEmojiOnly = isEmojiOnlyText(textWithoutUrl);
    textNode.className = `message__text${isEmojiOnly ? ' message__text--emoji' : ""}`;
    appendEmojiAwareText(textNode, textWithoutUrl);
    container.append(textNode);
    if (isEmojiOnly && container.childElementCount === 1) {
      container.classList.add('message__content--emoji');
      container.parentElement?.classList.add('message__bubble--emoji');
    }
  }

  if (videoUrl) {
    appendVideoPreview(container, videoUrl, firstUrl);
    return;
  }

  const link = document.createElement("a");
  const shouldAttemptImagePreview = Boolean(!videoUrl && firstUrl);
  link.className = shouldAttemptImagePreview ? 'message__media-link' : 'message__link';
  link.href = firstUrl;
  link.target = "_blank";
  link.rel = "noreferrer";

  if (!shouldAttemptImagePreview) {
    link.textContent = firstUrl;
    container.append(link);
    return;
  }

  const image = document.createElement("img");
  image.className = 'message__media';
  image.alt = "Imagen enviada";
  image.loading = "lazy";
  image.referrerPolicy = "no-referrer";
  image.addEventListener(
    "error",
    () => {
      link.className = 'message__link message__link--truncated';
      link.replaceChildren();
      link.textContent = firstUrl;
    },
    { once: true },
  );

  link.append(image);
  container.append(link);
  image.src = imageUrl || firstUrl;
}

function appendRichTextSegment(container, text) {
  const urlPattern = /https?:\/\/[^\s<>"']+/gi;
  let cursor = 0;
  let match;

  while ((match = urlPattern.exec(text))) {
    const candidate = match[0].replace(/[),.;]+$/g, "");
    let url;
    try {
      url = new URL(candidate).toString();
    } catch {
      continue;
    }

    const urlEnd = match.index + candidate.length;
    appendEmojiAwareText(container, text.slice(cursor, match.index));
    if (isRemoteVideoUrl(url)) {
      appendVideoPreview(container, url, candidate);
    } else if (isRemoteImageUrl(url)) {
      appendRemoteImage(container, url);
    } else {
      const link = document.createElement("a");
      link.className = "message__link";
      if (candidate.length > 120) link.classList.add("message__link--truncated");
      link.href = url;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = candidate;
      container.append(link);
    }
    cursor = urlEnd;
    urlPattern.lastIndex = urlEnd;
  }

  appendEmojiAwareText(container, text.slice(cursor));
}

export function truncateText(text, maxLength) {
  const value = String(text || "").trim();
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(0, maxLength - 3))}...`;
}

function findFirstUrl(text) {
  const matches = String(text || "").match(/https?:\/\/[^\s<>"']+/gi) || [];
  for (const match of matches) {
    const candidate = match.replace(/[),.;]+$/g, "");
    try {
      return new URL(candidate).toString();
    } catch {
      continue;
    }
  }
  return "";
}

function parseExplicitImageUrl(text) {
  const match = String(text || "")
    .trim()
    .match(/^(?:img|image)\s*=\s*(https?:\/\/\S+)$/i);
  if (!match) return "";
  const candidate = match[1].replace(/[),.;]+$/g, "");
  try {
    return new URL(candidate).toString();
  } catch {
    return "";
  }
}

function appendEmojiAwareText(container, text) {
  appendTextWithTimecodes(container, text, appendEmojiGraphemes);
}

export function appendEmojiGraphemes(container, text) {
  const value = String(text || "");
  if (typeof Intl.Segmenter !== "function") {
    const tokens = value.match(/\s+|[^\s]+/gu) || [];
    tokens.forEach((token) => {
      if (/^\s+$/u.test(token)) {
        container.append(document.createTextNode(token));
      } else {
        appendMessageTextToken(container, token, [...token].length);
      }
    });
    return;
  }

  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let token = "";
  let tokenLength = 0;
  const flushToken = () => {
    if (!token) return;
    appendMessageTextToken(container, token, tokenLength);
    token = "";
    tokenLength = 0;
  };

  for (const { segment } of segmenter.segment(value)) {
    if (/^\s+$/u.test(segment)) {
      flushToken();
      container.append(document.createTextNode(segment));
      continue;
    }

    if (!isEmojiSegment(segment)) {
      token += segment;
      tokenLength += 1;
      continue;
    }

    flushToken();
    const emoji = document.createElement("span");
    emoji.className = 'message__emoji';
    emoji.textContent = segment;
    container.append(emoji);
  }
  flushToken();
}

function appendMessageTextToken(container, token, graphemeLength) {
  if (
    graphemeLength < LONG_UNBROKEN_TOKEN_MIN_GRAPHEMES ||
    isEmojiSegment(token)
  ) {
    container.append(document.createTextNode(token));
    return;
  }

  const longToken = document.createElement("span");
  longToken.className = "message__long-token";
  longToken.textContent = token;
  container.append(longToken);
}

function isEmojiSegment(segment) {
  return /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Regional_Indicator}]/u.test(segment);
}

function appendVideoPreview(container, videoUrl, fallbackUrl) {
  const link = document.createElement("a");
  link.className = 'message__link message__link--truncated';
  link.href = fallbackUrl || videoUrl;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.textContent = fallbackUrl || videoUrl;
  container.append(link);

  const probe = document.createElement("video");
  let settled = false;
  probe.preload = "metadata";

  const cleanupProbe = () => {
    if (settled) return;
    settled = true;
    probe.removeAttribute("src");
    probe.load?.();
  };

  const renderVideo = () => {
    if (settled || !link.isConnected) return;
    if (!Number.isFinite(probe.duration) || probe.duration <= 0) {
      cleanupProbe();
      return;
    }
    if (probe.duration > CHAT_VIDEO_PREVIEW_MAX_SECONDS) {
      cleanupProbe();
      return;
    }

    const video = document.createElement("video");
    video.className = 'message__video';
    video.controls = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.addEventListener("error", () => {
      if (video.isConnected) video.replaceWith(link);
    }, { once: true });
    link.replaceWith(video);
    cleanupProbe();
    video.src = videoUrl;
    video.load();
  };

  probe.addEventListener("loadedmetadata", renderVideo, { once: true });
  probe.addEventListener("error", cleanupProbe, { once: true });
  window.setTimeout(cleanupProbe, 4000);
  probe.src = videoUrl;
  probe.load();
}

function isRemoteImageUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (!["http:", "https:"].includes(url.protocol)) return false;
  if (isLocalHostname(url.hostname)) return false;
  const path = url.pathname.toLowerCase();
  return REMOTE_IMAGE_EXTENSIONS.some((extension) => path.endsWith(extension));
}

function isRemoteVideoUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (!["http:", "https:"].includes(url.protocol)) return false;
  if (isLocalHostname(url.hostname)) return false;
  const path = url.pathname.toLowerCase();
  return REMOTE_VIDEO_EXTENSIONS.some((extension) => path.endsWith(extension));
}

function isLocalHostname(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (!host || host === "localhost" || host === "0.0.0.0" || host === "::1") return true;
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host) || /^169\.254\./.test(host)) return true;
  return false;
}
