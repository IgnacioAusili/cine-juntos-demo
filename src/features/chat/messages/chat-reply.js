import { dom } from "../../../core/dom.js";
import { state } from "../../../core/state.js";
import { hideTooltip } from "../../icons-tooltips.js";
import { focusChatInput } from "../composer/chat-input-focus.js";
import {
  getSystemMessageReplyText,
} from "../system-messages/chat-system-message-text.js";
import {
  configureReplyPreviewOperations,
  renderReplyPreview,
} from "./chat-reply-preview.js";

export { renderReplyPreview } from "./chat-reply-preview.js";
export { scrollToMessage, scrollToMessageFragment } from "./chat-message-navigation.js";

export function getReplyScope(input = dom.messageInput) {
  if (input === "mini" || input === "overlay" || input === "external") return input;
  if (
    input?.closest?.(".mini-player-surface")
    || (input?.ownerDocument && input.ownerDocument !== document)
  ) return "mini";
  return input === dom.overlayMessageInput
    || input?.id === "overlayMessageInput"
    || input?.dataset?.proxyFor === "overlayMessageInput"
    || Boolean(input?.closest?.(".player-chat"))
    ? "overlay"
    : "external";
}

export function getReplyTarget(input = dom.messageInput) {
  return state.chat.replyTargets[getReplyScope(input)];
}

export function setReplyTarget(message, focusInput = dom.messageInput, quote = null) {
  const scope = getReplyScope(focusInput);
  const previousTarget = state.chat.replyTargets[scope];
  const hadReplyTarget = Boolean(previousTarget);
  const isSameReplyTarget = previousTarget?.id === message.id;
  state.chat.replyTargets[scope] = {
    id: message.id,
    from: message.from || null,
    name: message.name || "Invitado",
    previewName: !message.system && message.from === state.session.clientId
      ? "(Vos)"
      : undefined,
    system: Boolean(message.system),
    videoEvent: message.videoEvent ? { ...message.videoEvent } : null,
    text: getReplyLabel(message),
    ...getSystemReplyPreview(message),
    quote: quote ? { text: quote.text, start: quote.start, end: quote.end } : null,
  };
  renderReplyPreview({
    scope,
    animate: !isSameReplyTarget,
    preserveHeight: hadReplyTarget && !isSameReplyTarget,
  });
  focusChatInput(focusInput);
  hideTooltip();
}

function getReplyLabel(message) {
  const text = String(message?.text || "").trim();
  if (text && !(text.startsWith("data:image/") && text.includes("base64,"))) return text;
  if (message?.audio) return "(Audio)";
  if (message?.image || (Array.isArray(message?.images) && message.images.length)) {
    return "(Imagen)";
  }
  return "";
}

function getSystemReplyPreview(message) {
  if (!message?.system) return {};

  const isMine = message.from === state.session.clientId;
  return {
    previewName: "Aviso del sistema",
    previewText: getSystemMessageReplyText(message, isMine),
  };
}

export function clearReplyTarget(input = "external", expectedTargetId = null) {
  const scope = getReplyScope(input);
  const currentTarget = state.chat.replyTargets[scope];
  if (expectedTargetId && currentTarget?.id !== expectedTargetId) return;
  state.chat.replyTargets[scope] = null;
  renderReplyPreview({ scope });
}

configureReplyPreviewOperations({ clearReplyTarget });
