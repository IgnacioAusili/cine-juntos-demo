import { hasInlineFormatting, parseInlineFormatting } from "../inline-formatting-markup.js";
import { refreshTooltipForTarget } from "../../icons-tooltips.js";
import { applyEmbeddedImageDimensions } from "./chat-message-media.js";

export { hasInlineFormatting };

const copyFeedbackTimers = new WeakMap();

export function isQuoteOnlyMessage(value) {
  const nodes = parseInlineFormatting(String(value ?? "").trim());
  let hasQuote = false;

  const hasVisibleText = (node) => {
    if (node.type === "text") return Boolean(node.value.trim());
    return (node.children || []).some(hasVisibleText);
  };

  const onlyQuotesAndWhitespace = nodes.every((node) => {
    if (node.type === "text") return !node.value.trim();
    if (node.format !== "quote") return false;
    hasQuote ||= hasVisibleText(node);
    return true;
  });

  return onlyQuotesAndWhitespace && hasQuote;
}

export function appendRemoteImage(container, imageUrl) {
  const link = document.createElement("a");
  link.className = "message__media-link";
  link.href = imageUrl;
  link.target = "_blank";
  link.rel = "noreferrer";

  const image = document.createElement("img");
  image.className = "message__media";
  applyEmbeddedImageDimensions(image, imageUrl);
  image.alt = "Imagen enviada";
  image.loading = "lazy";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => {
    link.className = "message__link message__link--truncated";
    link.replaceChildren();
    link.textContent = imageUrl;
  }, { once: true });
  link.append(image);
  container.append(link);
  image.src = imageUrl;
}

export function appendInlineFormatting(container, text, appendPlainText, depth = 0) {
  if (depth > 8) {
    appendPlainText(container, text);
    return;
  }
  appendFormattedNodes(container, parseInlineFormatting(text), appendPlainText, depth, true);
}

export function appendInlineFormattingPreview(container, text, appendPlainText) {
  appendFormattedNodes(container, parseInlineFormatting(text), appendPlainText, 0, false);
}

function appendFormattedNodes(container, nodes, appendPlainText, depth, interactive) {
  if (depth > 8) {
    nodes.forEach((node) => appendPlainText(container, node.type === "text" ? node.value : serializeNodeText(node)));
    return;
  }

  nodes.forEach((node) => {
    if (node.type === "text") {
      appendPlainText(container, node.value);
      return;
    }

    if (node.format === "link") {
      const link = document.createElement(interactive ? "a" : "span");
      link.className = "message__link";
      if (interactive) {
        link.href = node.url;
        link.target = "_blank";
        link.rel = "noreferrer";
        const label = getFormattedNodeText(node.children).trim();
        if (label.length > 120) link.classList.add("message__link--truncated");
        if (!isSameLinkLabel(label, node.url)) {
          link.dataset.tooltip = `Ir a ${truncateAliasTooltipUrl(node.url)}`;
        }
      }
      appendFormattedNodes(link, node.children, appendPlainText, depth + 1, interactive);
      container.append(link);
      return;
    }

    if (node.format === "monospace") {
      const code = document.createElement("code");
      code.className = `message__monospace${interactive ? " message__monospace--copyable" : ""}`;
      appendFormattedNodes(code, node.children, appendPlainText, depth + 1, interactive);
      if (interactive) {
        code.setAttribute("role", "button");
        code.setAttribute("tabindex", "0");
        code.setAttribute("aria-label", "Copiar texto monoespaciado");
        code.dataset.tooltip = "Copiar texto";
        appendCopyConfirmation(code);
        code.addEventListener("click", (event) => {
          event.preventDefault();
          void copyMonospaceText(code);
        });
        code.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          void copyMonospaceText(code);
        });
      }
      container.append(code);
      return;
    }

    if (node.format === "quote") {
      const quote = document.createElement("span");
      quote.className = interactive ? "message__quote" : "message__quote message__quote--preview";
      appendFormattedNodes(quote, node.children, appendPlainText, depth + 1, interactive);
      container.append(quote);
      return;
    }

    const tagNames = { bold: "strong", italic: "em", underline: "u", strike: "s", spoiler: "span" };
    const element = document.createElement(tagNames[node.format] || "span");
    if (node.format === "italic") element.className = "message__italic";
    if (node.format === "strike") element.className = "message__strike";
    if (node.format === "spoiler") {
      element.className = "message__spoiler";
      if (interactive) {
        element.setAttribute("role", "button");
        element.setAttribute("tabindex", "0");
        element.setAttribute("aria-label", "Mostrar spoiler");
        element.setAttribute("aria-pressed", "false");
        element.dataset.tooltip = "Mostrar spoiler";
        element.addEventListener("click", () => toggleSpoiler(element));
        element.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          toggleSpoiler(element);
        });
      }
    }
    appendFormattedNodes(element, node.children, appendPlainText, depth + 1, interactive);
    container.append(element);
  });
}

function getFormattedNodeText(nodes) {
  return nodes.map((node) => node.type === "text"
    ? node.value
    : getFormattedNodeText(node.children || [])).join("");
}

function isSameLinkLabel(label, url) {
  if (label === url) return true;
  try {
    return new URL(label).href === url;
  } catch {
    return false;
  }
}

function truncateAliasTooltipUrl(url) {
  const value = String(url || "");
  const maxLength = 64;
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function appendCopyConfirmation(code) {
  const confirmation = code.ownerDocument.createElement("span");
  confirmation.className = "message__copy-confirmation";
  confirmation.setAttribute("aria-hidden", "true");
  const icon = code.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "3");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");
  const check = code.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path");
  check.setAttribute("d", "m20 6-11 11-5-5");
  icon.append(check);
  confirmation.append(icon);
  code.append(confirmation);
}

function serializeNodeText(node) {
  if (node.type === "text") return node.value;
  return (node.children || []).map(serializeNodeText).join("");
}

async function copyMonospaceText(element) {
  const text = element.childNodes.length
    ? [...element.childNodes].filter((node) => !node.classList?.contains("message__copy-confirmation")).map((node) => node.textContent || "").join("")
    : element.textContent || "";
  if (!text) return;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      showCopyConfirmation(element);
      return true;
    } catch {
      // Continue with the synchronous clipboard fallback below.
    }
  }
  if (copyTextWithTemporaryInput(element.ownerDocument, text)) {
    showCopyConfirmation(element);
    return true;
  }
  return false;
}

function showCopyConfirmation(element) {
  window.clearTimeout(copyFeedbackTimers.get(element));
  element.classList.add("message__monospace--copied");
  copyFeedbackTimers.set(element, window.setTimeout(() => {
    element.classList.remove("message__monospace--copied");
    copyFeedbackTimers.delete(element);
  }, 1600));
}

function copyTextWithTemporaryInput(documentRef, text) {
  const activeElement = documentRef.activeElement;
  const selection = documentRef.getSelection();
  const savedRanges = selection
    ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange())
    : [];
  const input = documentRef.createElement("textarea");
  input.value = text;
  input.readOnly = true;
  input.setAttribute("aria-hidden", "true");
  input.style.position = "fixed";
  input.style.opacity = "0";
  input.style.pointerEvents = "none";
  documentRef.body.append(input);
  input.select();
  try {
    return documentRef.execCommand("copy");
  } catch {
    // Clipboard access may be disabled by the browser.
    return false;
  } finally {
    input.remove();
    if (activeElement?.isConnected) activeElement.focus({ preventScroll: true });
    if (selection) {
      selection.removeAllRanges();
      savedRanges.forEach((range) => selection.addRange(range));
    }
  }
}

function toggleSpoiler(element) {
  const revealed = element.classList.toggle("message__spoiler--revealed");
  element.setAttribute("aria-label", revealed ? "Ocultar spoiler" : "Mostrar spoiler");
  element.setAttribute("aria-pressed", String(revealed));
  element.dataset.tooltip = revealed ? "Ocultar spoiler" : "Mostrar spoiler";
  refreshTooltipForTarget(element);
}
