// Menu contextual del mensaje: posicion, ocultado y copiado de texto.
import { dom } from "../../../core/dom.js";
import { state, logEvent } from "../../../core/state.js";
import { openChatLinkInNewWindow } from "./chat-link-confirmation.js";
import { openMediaPreviewTab } from "./media-preview-tab.js";
import { openLightboxForImage } from "./image-lightbox.js";
import { getRenderableMessageAudio, runMessageAudioMenuAction } from "./message-audio-player.js";

let currentLinkHref = "";
let currentQuoteSelection = null;
let currentImageSource = "";
let currentImageAlt = "";
let currentImageElement = null;

export function showMessageMenu(message, x, y, replyInput = null, linkHref = "", imageSource = "", imageAlt = "") {
  if (dom.messageMenu.dataset.contextToggleBound !== "true") {
    dom.messageMenu.dataset.contextToggleBound = "true";
    dom.messageMenu.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      hideMessageMenu();
    });
  }
  clearMessageMenuSourceState();
  state.chat.menuMessage = message;
  state.chat.menuReplyInput = replyInput;
  currentLinkHref = imageSource ? "" : getOpenableLinkHref(linkHref);
  currentQuoteSelection = getSelectedQuoteFragment(message, replyInput);
  const messageSource = getMessageMenuSource(message, replyInput);
  const renderedImage = messageSource?.querySelector(".message__media");
  currentImageSource = imageSource || renderedImage?.currentSrc || renderedImage?.src || "";
  currentImageAlt = imageAlt || renderedImage?.alt || "Imagen adjunta";
  currentImageElement = [...(messageSource?.querySelectorAll(".message__media") || [])]
    .find((image) => image.currentSrc === currentImageSource || image.src === currentImageSource)
    || (imageSource ? null : renderedImage)
    || null;
  const quoteButton = dom.messageMenu.querySelector('[data-action="quote-selection"]');
  if (quoteButton) quoteButton.hidden = !currentQuoteSelection;
  const openLinkButton = dom.messageMenu.querySelector('[data-action="open-link"]');
  if (openLinkButton) openLinkButton.hidden = !currentLinkHref;
  const openImageButton = dom.messageMenu.querySelector('[data-action="open-image"]');
  if (openImageButton) openImageButton.hidden = !currentImageSource;
  dom.messageMenu.querySelectorAll('[data-action="download-image"], [data-action="expand-image"]')
    .forEach((button) => { button.hidden = !currentImageSource; });
  const reactionButton = dom.messageMenu.querySelector('[data-action="react"]');
  if (reactionButton) reactionButton.hidden = Boolean(message.system);
  const hasAudio = Boolean(getRenderableMessageAudio(message, message?.text || ""));
  dom.messageMenu.querySelectorAll('[data-action="download-audio"], [data-action="open-audio"], [data-action="expand-audio"]')
    .forEach((button) => { button.hidden = !hasAudio; });
  state.chat.messageMenuOpenedAt = Date.now();
  dom.messageMenu.hidden = false;
  const rect = dom.messageMenu.getBoundingClientRect();
  const left = Math.min(window.innerWidth - rect.width - 8, Math.max(8, x));
  const top = Math.min(window.innerHeight - rect.height - 8, Math.max(8, y));
  dom.messageMenu.style.left = `${left}px`;
  dom.messageMenu.style.top = `${top}px`;
  markMessageMenuSource(message, replyInput);
}

export function hideMessageMenu() {
  clearMessageMenuSourceState();
  state.chat.menuMessage = null;
  state.chat.menuReplyInput = null;
  currentLinkHref = "";
  currentQuoteSelection = null;
  currentImageSource = "";
  currentImageAlt = "";
  currentImageElement = null;
  dom.messageMenu.hidden = true;
}

export function getCurrentMessageMenuQuoteSelection() {
  return currentQuoteSelection;
}

export function openMessageMenuLink() {
  if (!currentLinkHref) return;
  openChatLinkInNewWindow(currentLinkHref);
  hideMessageMenu();
}

export function openMessageMenuImage() {
  if (!currentImageSource) return;
  const opened = openMediaPreviewTab({
    kind: "image",
    src: currentImageSource,
    title: currentImageAlt,
    alt: currentImageAlt,
  });
  if (opened) hideMessageMenu();
}

export function openMessageMenuImageAction(action) {
  if (!currentImageSource) return false;

  if (action === "download-image") {
    void downloadMessageImage(currentImageSource, currentImageAlt);
    hideMessageMenu();
    return true;
  }
  if (action === "expand-image") {
    const opened = openLightboxForImage({
      image: currentImageElement,
      src: currentImageSource,
      alt: currentImageAlt,
    });
    if (opened) hideMessageMenu();
    return opened;
  }
  return false;
}

export function openMessageMenuAudioAction(action) {
  const message = state.chat.menuMessage;
  if (!message) return false;
  const replyInput = state.chat.menuReplyInput;
  const player = getMessageMenuSource(message, replyInput)?.querySelector(".message__audio-player");
  const handled = runMessageAudioMenuAction(action, message, player);
  if (handled) hideMessageMenu();
  return handled;
}

function getOpenableLinkHref(value) {
  const candidate = String(value || "").trim();
  if (!candidate) return "";

  try {
    const url = new URL(candidate, window.location.href);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

async function downloadMessageImage(source, alt) {
  let objectUrl = "";
  try {
    const response = await fetch(source);
    if (!response.ok) throw new Error("No se pudo descargar la imagen.");
    const blob = await response.blob();
    objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = getImageDownloadName(source, alt, blob.type);
    link.click();
  } catch {
    const link = document.createElement("a");
    link.href = source;
    link.download = getImageDownloadName(source, alt);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.click();
  } finally {
    if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

function getImageDownloadName(source, alt, mimeType = "") {
  try {
    const filename = decodeURIComponent(new URL(source, window.location.href).pathname.split("/").pop() || "");
    if (filename && /\.[a-z\d]{2,6}$/i.test(filename)) return sanitizeImageDownloadName(filename);
  } catch {
    // Las fuentes data: no incluyen un nombre de archivo descargable.
  }

  const extension = String(mimeType).split("/")[1]?.toLowerCase().replace("jpeg", "jpg").replace("svg+xml", "svg");
  const baseName = String(alt || "imagen").replace(/\.[^.]+$/, "");
  return `${sanitizeImageDownloadName(baseName)}.${extension || "png"}`;
}

function sanitizeImageDownloadName(value) {
  return String(value || "imagen").trim().replace(/[\\/:*?"<>|]+/g, "_") || "imagen";
}

function markMessageMenuSource(message, replyInput) {
  getMessageMenuSource(message, replyInput)?.classList.add('message-menu--open');
}

function getMessageMenuSource(message, replyInput = state.chat.menuReplyInput) {
  const container = replyInput === dom.overlayMessageInput ? dom.overlayMessages : dom.messages;
  return Array.from(container?.children || []).find(
    (candidate) => candidate._chatMessage === message || candidate.dataset.messageId === message?.id,
  );
}

function getSelectedQuoteFragment(message, replyInput) {
  const content = getMessageMenuSource(message, replyInput)?.querySelector(".message__content");
  const selection = window.getSelection();
  if (!content || !selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!content.contains(range.startContainer) || !content.contains(range.endContainer)) return null;

  let start = getTextOffset(content, range.startContainer, range.startOffset);
  let end = getTextOffset(content, range.endContainer, range.endOffset);
  if (end < start) [start, end] = [end, start];
  const selectedText = content.textContent.slice(start, end);
  const leadingSpace = selectedText.length - selectedText.trimStart().length;
  const text = selectedText.trim();
  if (!text) return null;

  start += leadingSpace;
  end = start + text.length;
  return { text: text.slice(0, 180), start, end };
}

function getTextOffset(root, target, targetOffset) {
  let textOffset = 0;
  let result = 0;
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (node === target) {
      if (node.nodeType === Node.TEXT_NODE) {
        result = textOffset + Math.max(0, Math.min(node.nodeValue.length, targetOffset));
      } else {
        for (let index = 0; index < Math.min(node.childNodes.length, targetOffset); index += 1) {
          textOffset += node.childNodes[index].textContent?.length || 0;
        }
        result = textOffset;
      }
      found = true;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      textOffset += node.nodeValue.length;
      return;
    }
    for (const child of node.childNodes) visit(child);
  };
  visit(root);
  return result;
}

function clearMessageMenuSourceState() {
  document.querySelectorAll('.message-menu--open').forEach((item) => {
    item.classList.remove('message-menu--open');
  });
}

export function copyMessageText(message) {
  navigator.clipboard?.writeText(message.text || "").catch(() => {});
  logEvent("chat", "Mensaje copiado.");
}

export function selectMessageText(message, replyInput = state.chat.menuReplyInput) {
  const bubble = getMessageMenuSource(message, replyInput)?.querySelector(".message__bubble");
  const selection = window.getSelection();
  if (!bubble || !selection) return false;

  const textRoots = [...bubble.querySelectorAll(".message__text, .message__system-text, .message__link")]
    .filter((element) => {
      if (element.closest(".message__reply")) return false;
      return !element.parentElement?.closest(".message__text, .message__system-text");
    });
  if (!textRoots.length) return false;

  const range = document.createRange();
  range.setStartBefore(textRoots[0]);
  range.setEndAfter(textRoots.at(-1));
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}
