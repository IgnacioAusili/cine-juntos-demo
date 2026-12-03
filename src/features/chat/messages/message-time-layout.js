import { dom } from "../../../core/dom.js";
import {
  applyStandaloneTextTimeLayout,
  prepareMediaTextFlow,
} from "./message-time-media-layout.js";

const TIME_GAP_PX = 8;
const STANDALONE_TIME_GAP_PX = 5;
const LINE_TOLERANCE_PX = 1;
const chatLayoutTransitionClasses = [
  "session-view--chat-dock-switching",
  "session-view--chat-bottom-collapse-visual",
  "session-view--chat-bottom-expand-visual",
  "session-view--chat-bottom-mobile-collapse-visual",
  "session-view--chat-bottom-mobile-expand-visual",
  "session-view--chat-bottom-mobile-curtain-active",
  "session-view--chat-bottom-pc-collapse-visual",
  "session-view--chat-bottom-pc-expand-visual",
  "session-view--chat-bottom-pc-collapse-controls-transition",
  "session-view--chat-bottom-pc-expand-controls-transition",
  "session-view--chat-bottom-curtain-active",
];

let scheduledFrame = 0;
const observerRecords = new WeakMap();
const observedMediaImages = new WeakSet();
const pendingChatMessages = new Set();
let pendingChatAdjustment = false;
let pendingChatAdjustmentFrame = 0;

function isOverlayChatTransforming() {
  const animations = dom.playerChat?.getAnimations?.();
  return Boolean(animations?.some((animation) =>
    animation.transitionProperty === "transform" && animation.playState === "running",
  ));
}

function isExternalChatLayoutTransitioning() {
  const view = dom.sessionView;
  if (chatLayoutTransitionClasses.some((className) => view?.classList.contains(className))) return true;
  return [dom.chatArea, dom.workspace].some((element) =>
    element?.getAnimations?.().some((animation) => animation.playState === "running"),
  );
}

function isMessageContainerTransitioning(container) {
  if (container === dom.overlayMessages) return isOverlayChatTransforming();
  if (container === dom.messages) return isExternalChatLayoutTransitioning();
  return false;
}

function deferChatTimeAdjustment(message = null) {
  if (message) pendingChatMessages.add(message);
  else pendingChatAdjustment = true;
  if (pendingChatAdjustmentFrame) return;

  const flushWhenLayoutSettles = () => {
    pendingChatAdjustmentFrame = 0;
    if (isOverlayChatTransforming() || isExternalChatLayoutTransitioning()) {
      pendingChatAdjustmentFrame = window.requestAnimationFrame(flushWhenLayoutSettles);
      return;
    }

    const adjustAll = pendingChatAdjustment;
    const messages = [...pendingChatMessages];
    pendingChatAdjustment = false;
    pendingChatMessages.clear();
    if (adjustAll) {
      scheduleMessageTimeAdjustment();
      return;
    }
    messages.forEach((pendingMessage) => scheduleMessageTimeAdjustmentForMessage(pendingMessage));
  };

  pendingChatAdjustmentFrame = window.requestAnimationFrame(flushWhenLayoutSettles);
}

export function scheduleMessageTimeAdjustment() {
  if (scheduledFrame) return;
  scheduledFrame = window.requestAnimationFrame(() => {
    scheduledFrame = 0;
    adjustMessageTimes();
  });
}

export function scheduleMessageTimeAdjustmentForMessage(message) {
  if (!message) return;
  observeMessageTimeTarget(message);
  observeMessageTimeMedia(message);
  window.requestAnimationFrame(() => {
    if (!message.isConnected) return;
    const container = message.closest('.chat-message-list, .chat-message-list.chat-message-list--overlay');
    if (isMessageContainerTransitioning(container)) {
      deferChatTimeAdjustment(message);
      return;
    }
    if (!isMessageTimeTargetVisible(message, container)) return;
    adjustMessageTimeForBubble(message);
  });
}

function observeMessageTimeMedia(message) {
  message.querySelectorAll?.('.message__media').forEach((image) => {
    if (observedMediaImages.has(image)) return;
    observedMediaImages.add(image);
    if (image.complete) return;
    image.addEventListener(
      'load',
      () => scheduleMessageTimeAdjustmentForMessage(message),
      { once: true },
    );
  });
}

export function adjustMessageTimes() {
  for (const container of [dom.messages, dom.overlayMessages]) {
    const record = ensureMessageTimeObserver(container);
    if (!record) continue;
    if (isMessageContainerTransitioning(container)) {
      deferChatTimeAdjustment();
      continue;
    }
    if (!isMessageContainerReady(container)) continue;

    if (!record.observer) {
      container.querySelectorAll('.message').forEach((message) => {
        if (isMessageTimeTargetVisible(message, container)) adjustMessageTimeForBubble(message);
      });
      continue;
    }

    for (const message of record.visibleMessages) {
      if (message.isConnected) {
        adjustMessageTimeForBubble(message);
      } else {
        record.visibleMessages.delete(message);
        record.observer.unobserve(message);
      }
    }
  }
}

function observeMessageTimeTarget(message) {
  const container = message.closest('.chat-message-list, .chat-message-list.chat-message-list--overlay');
  const record = ensureMessageTimeObserver(container);
  record?.observer?.observe(message);
}

function ensureMessageTimeObserver(container) {
  if (!container) return null;
  const existing = observerRecords.get(container);
  if (existing) return existing;

  const record = { visibleMessages: new Set(), observer: null };
  if (typeof IntersectionObserver !== "function") {
    observerRecords.set(container, record);
    return record;
  }

  record.observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio > 0) {
          record.visibleMessages.add(entry.target);
          scheduleMessageTimeAdjustmentForMessage(entry.target);
        } else {
          record.visibleMessages.delete(entry.target);
        }
      }
    },
    { root: container, threshold: [0, 0.01] },
  );
  observerRecords.set(container, record);
  container.querySelectorAll('.message').forEach((message) => record.observer.observe(message));
  return record;
}

function isMessageContainerReady(container) {
  if (!container) return false;
  const rect = container.getBoundingClientRect();
  return rect.width >= 32 && rect.height > 0;
}

function isMessageTimeTargetVisible(message, container) {
  if (!isMessageContainerReady(container)) return false;
  const messageRect = message.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  return (
    messageRect.width > 0 &&
    messageRect.height > 0 &&
    messageRect.right > containerRect.left &&
    messageRect.left < containerRect.right &&
    messageRect.bottom > containerRect.top &&
    messageRect.top < containerRect.bottom
  );
}

export function adjustMessageTimeForBubble(bubble) {
  if (!bubble) return;
  const container = bubble.closest?.('.chat-message-list, .chat-message-list.chat-message-list--overlay');
  if (isMessageContainerTransitioning(container)) {
    deferChatTimeAdjustment(bubble);
    return;
  }
  const messageBubble = bubble.matches?.('.message__bubble')
    ? bubble
    : bubble.querySelector('.message__bubble');
  if (!messageBubble) return;

  const timeAnchor = messageBubble.querySelector('.message__time-anchor');
  if (!timeAnchor) return;

  const text = messageBubble.querySelector('.message__text');
  const content = messageBubble.querySelector('.message__content');
  const hasReply = Boolean(content?.querySelector('.message__reply'));
  const isAudioTimeAnchor = timeAnchor.classList.contains('message__audio-time-anchor');
  const hasAudioText = Boolean(
    text &&
    content &&
    messageBubble.classList.contains('message__bubble--with-audio') &&
    !hasReply,
  );
  const textRow = messageBubble.querySelector('.message__reply-text-row');
  const hasReplyText = Boolean(hasReply && textRow && text);
  const hasMediaContent = Boolean(
    content?.querySelector('.message__media, .message__video, .message__media-link'),
  );
  const hasStackedImageContent = Boolean(
    content?.querySelector(
      ':scope > .message__media-strip-shell, :scope > .message__media-link > .message__media',
    ),
  );
  const audioPlayer = content?.querySelector(':scope > .message__audio-player');
  const hasImageAudioWithoutText = Boolean(
    !hasReply &&
    !text &&
    hasStackedImageContent &&
    messageBubble.classList.contains('message__bubble--with-audio') &&
    audioPlayer,
  );
  const hasReplyImageWithoutText = Boolean(
    hasReply &&
    textRow &&
    (timeAnchor.parentElement === textRow || timeAnchor.parentElement === content) &&
    hasStackedImageContent &&
    !isAudioTimeAnchor &&
    !text,
  );
  const hasMediaText = Boolean(
    text && content && hasMediaContent && hasStackedImageContent && !hasReply,
  );
  if (hasMediaText) {
    messageBubble.classList.add('message__bubble--media-text');
    content.classList.add('message__content--media-text');
  }
  if (hasReply && isAudioTimeAnchor) {
    if (audioPlayer && timeAnchor.parentElement !== audioPlayer) audioPlayer.append(timeAnchor);
    timeAnchor.classList.remove('message__time-anchor--trailing');
    timeAnchor.dataset.layoutKey = getMessageTimeLayoutKey(messageBubble, timeAnchor, text);
    return;
  }
  const isEmojiOnly = messageBubble.classList.contains('message__bubble--emoji-only');
  const isQuoteOnly = messageBubble.classList.contains('message__bubble--quote-only');

  // Emojis y citas únicas reservan una franja debajo de su contenido para la hora.
  if (isEmojiOnly || isQuoteOnly) {
    const layoutKey = getMessageTimeLayoutKey(messageBubble, timeAnchor, text);
    if (timeAnchor.dataset.layoutKey === layoutKey) return;
    resetStandaloneTimeLayout(messageBubble, content, timeAnchor);
    resetMessageTimeLayout(timeAnchor);
    restoreOriginalText(text);
    timeAnchor.dataset.layoutKey = getMessageTimeLayoutKey(messageBubble, timeAnchor, text);
    return;
  }

  const layoutKey = getMessageTimeLayoutKey(messageBubble, timeAnchor, text);
  const usesContentTextFlow = hasMediaText || hasAudioText;
  const timeAnchorHasExpectedParent = hasImageAudioWithoutText
    ? timeAnchor.parentElement === audioPlayer
    : hasReplyImageWithoutText
      ? timeAnchor.parentElement === content
      : hasReplyText
        ? timeAnchor.parentElement === textRow
      : !usesContentTextFlow || timeAnchor.parentElement === content;
  if (
    timeAnchor.dataset.layoutKey === layoutKey &&
    timeAnchorHasExpectedParent
  ) {
    return;
  }

  resetStandaloneTimeLayout(messageBubble, content, timeAnchor);
  resetMessageTimeLayout(timeAnchor);
  restoreOriginalText(text);

  const lineHeight = getBubbleLineHeight(messageBubble);
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) return;

  if (hasImageAudioWithoutText) {
    audioPlayer.append(timeAnchor);
    timeAnchor.classList.add('message__audio-time-anchor');
  } else if (hasReplyImageWithoutText) {
    applyTrailingTimeLayout(content, timeAnchor);
  } else if (hasReplyText) {
    textRow.prepend(timeAnchor);
    stabilizeFloatLayout(textRow, timeAnchor, lineHeight);
  } else if (hasAudioText) {
    content.insertBefore(timeAnchor, text);
    stabilizeFloatLayout(text, timeAnchor, lineHeight);
    if (shouldUseStandaloneTimeLayout(text, timeAnchor)) {
      applyStandaloneTextTimeLayout(content, text, timeAnchor, STANDALONE_TIME_GAP_PX);
    }
  } else if (hasMediaText) {
    prepareMediaTextFlow(messageBubble, content, text, timeAnchor);
    stabilizeFloatLayout(text, timeAnchor, lineHeight);
    if (shouldUseStandaloneTimeLayout(text, timeAnchor)) {
      applyStandaloneTextTimeLayout(content, text, timeAnchor, STANDALONE_TIME_GAP_PX);
    }
  } else if (text && !hasMediaContent) {
    stabilizeFloatLayout(text, timeAnchor, lineHeight);
    if (shouldUseStandaloneTimeLayout(text, timeAnchor)) {
      // No forzar un <br> para hacer lugar a la hora: eso deja huecos al
      // final de la línea anterior. Se conserva el wrapping natural y solo
      // la hora pasa a su propia franja inferior.
      applyStandaloneTimeLayout(messageBubble, content, timeAnchor);
    }
  } else {
    applyFloatLayout(timeAnchor, lineHeight, "100%");
  }

  timeAnchor.dataset.layoutKey = getMessageTimeLayoutKey(messageBubble, timeAnchor, text);
}

function getMessageTimeLayoutKey(bubble, timeAnchor, text) {
  // offsetWidth/Height conservan el tamaño de layout y no incluyen la escala
  // visual del panel mientras abre o cierra.
  const bubbleWidth = bubble.offsetWidth;
  const media = bubble.querySelector('.message__media-strip-shell, .message__media, .message__video');
  const textWidth = text?.offsetWidth ?? 0;
  const textHeight = text?.offsetHeight ?? 0;
  const timeWidth = timeAnchor.querySelector('.message__time')?.offsetWidth ?? 0;
  const style = window.getComputedStyle(bubble);

  return [
    bubbleWidth,
    media?.offsetWidth ?? 0,
    media?.offsetHeight ?? 0,
    textWidth,
    textHeight,
    timeWidth,
    style.fontSize,
    style.lineHeight,
  ].join("|");
}

function resetStandaloneTimeLayout(bubble, content, timeAnchor) {
  bubble.classList.remove("message__bubble--standalone-time-layout");
  content?.classList.remove("message__content--standalone-time-layout");
  timeAnchor.classList.remove(
    "message__time-anchor--standalone-time-layout",
    "message__time-anchor--standalone-media-layout",
    "message__time-anchor--inside-time-row",
  );
  bubble.style.removeProperty("display");
  bubble.style.removeProperty("flex-direction");
  content?.style.removeProperty("display");
  content?.style.removeProperty("width");
  content?.style.removeProperty("order");
  timeAnchor.style.removeProperty("order");
  timeAnchor.style.removeProperty("justify-content");
  timeAnchor.style.removeProperty("align-items");
}

function applyStandaloneTimeLayout(bubble, content, timeAnchor) {
  timeAnchor.classList.remove("message__time-anchor--float-layout");
  bubble.classList.add("message__bubble--standalone-time-layout");
  content.classList.add("message__content--standalone-time-layout");
  timeAnchor.classList.add("message__time-anchor--standalone-time-layout");
  timeAnchor.classList.toggle(
    "message__time-anchor--inside-time-row",
    Boolean(timeAnchor.closest(".message__time-row")),
  );
  timeAnchor.querySelector('.message__time')?.style.removeProperty("transform");
}

function applyTrailingTimeLayout(content, timeAnchor) {
  content.append(timeAnchor);
  timeAnchor.classList.add('message__time-anchor--trailing');
  timeAnchor.style.marginTop = `${STANDALONE_TIME_GAP_PX}px`;
}

function resetMessageTimeLayout(timeAnchor) {
  timeAnchor.classList.remove(
    'message__time-anchor--trailing',
    "message__time-anchor--float-layout",
    "message__time-anchor--layout-measuring-hidden",
  );
  timeAnchor.style.removeProperty("float");
  timeAnchor.style.removeProperty("height");
  timeAnchor.style.removeProperty("margin-left");
  timeAnchor.style.removeProperty("margin-top");
  timeAnchor.style.removeProperty("width");
  timeAnchor.style.removeProperty("shape-outside");
  timeAnchor.style.removeProperty("order");
  timeAnchor.style.removeProperty("align-self");
  timeAnchor.style.removeProperty("display");
  timeAnchor.style.removeProperty("visibility");
  timeAnchor.style.removeProperty("transform");
  timeAnchor.style.removeProperty("--message-time-standalone-gap");
  timeAnchor.querySelector('.message__time')?.style.removeProperty("transform");
}

function getBubbleLineHeight(bubble) {
  const computedStyle = window.getComputedStyle(bubble);
  const lineHeight = Number.parseFloat(computedStyle.lineHeight);
  if (Number.isFinite(lineHeight)) return lineHeight;

  const fontSize = Number.parseFloat(computedStyle.fontSize);
  return Number.isFinite(fontSize) ? fontSize * 1.2 : 0;
}

function applyFloatLayout(timeAnchor, lineHeight, height) {
  timeAnchor.classList.add("message__time-anchor--float-layout");
  timeAnchor.style.height = height;
  timeAnchor.style.removeProperty("width");
  timeAnchor.style.marginLeft = `${TIME_GAP_PX}px`;
  timeAnchor.style.shapeOutside = `inset(calc(100% - ${lineHeight}px) 0 0)`;
}

function stabilizeFloatLayout(target, timeAnchor, lineHeight) {
  timeAnchor.classList.add("message__time-anchor--layout-measuring-hidden");
  const text = target.matches?.(".message__text")
    ? target
    : target.querySelector?.(".message__text");
  const measuredHeight = target.matches?.(".message__text") && text
    ? getTextLineRects(text).length * lineHeight
    : target.getBoundingClientRect().height;
  let targetHeight = Math.max(lineHeight, Math.ceil(measuredHeight));
  timeAnchor.classList.remove("message__time-anchor--layout-measuring-hidden");

  for (let attempt = 0; attempt < 8; attempt += 1) {
    applyFloatLayout(timeAnchor, lineHeight, `${targetHeight}px`);
    const lastLine = text ? getTextLineRects(text).at(-1) : null;
    const time = timeAnchor.querySelector('.message__time')?.getBoundingClientRect();
    if (!lastLine || !time) return;

    if (timeFitsLastTextLine(text, timeAnchor)) {
      alignTimeWithLastTextLine(lastLine, timeAnchor);
      return;
    }

    const correction = time.top < lastLine.top - LINE_TOLERANCE_PX
      ? lastLine.top - time.top
      : time.top > lastLine.bottom + LINE_TOLERANCE_PX
        ? lastLine.bottom - time.top
        : lineHeight;
    // Una línea nueva puede requerir casi un line-height completo, no solo 1 px.
    targetHeight = Math.max(lineHeight, Math.ceil(targetHeight + correction));
  }
}

function alignTimeWithLastTextLine(lastLine, timeAnchor) {
  const time = timeAnchor.querySelector('.message__time');
  if (!time) return;

  const timeRect = time.getBoundingClientRect();
  const verticalOffset = lastLine.bottom - timeRect.bottom;
  if (Math.abs(verticalOffset) <= LINE_TOLERANCE_PX) {
    time.style.removeProperty("transform");
    return;
  }

  time.style.transform = `translateY(${verticalOffset}px)`;
}

function restoreOriginalText(text) {
  if (!text || !Object.hasOwn(text.dataset, "messageTimeText")) return;
  text.replaceChildren(document.createTextNode(text.dataset.messageTimeText));
}

function timeFitsLastTextLine(text, timeAnchor) {
  const lineRects = getTextLineRects(text);
  const time = timeAnchor.querySelector('.message__time')?.getBoundingClientRect();
  const lastLine = lineRects.at(-1);
  if (!lastLine || !time) return true;

  const sharesLine =
    time.top >= lastLine.top - LINE_TOLERANCE_PX &&
    time.top <= lastLine.bottom + LINE_TOLERANCE_PX;
  return sharesLine && lastLine.right <= time.left + LINE_TOLERANCE_PX;
}

function shouldUseStandaloneTimeLayout(text, timeAnchor) {
  if (!timeFitsLastTextLine(text, timeAnchor)) return true;

  const linesWithTime = getTextLineRects(text).length;
  if (linesWithTime <= 1) return false;

  const previousDisplay = timeAnchor.style.display;
  timeAnchor.classList.add("message__time-anchor--layout-measuring-hidden");
  try {
    return getTextLineRects(text).length < linesWithTime;
  } finally {
    timeAnchor.classList.remove("message__time-anchor--layout-measuring-hidden");
    if (previousDisplay) timeAnchor.style.display = previousDisplay;
  }
}

function getTextLineRects(text) {
  const range = document.createRange();
  range.selectNodeContents(text);
  const rows = [];

  for (const rect of range.getClientRects()) {
    if (rect.width <= 0 || rect.height <= 0) continue;
    const row = rows.find((candidate) => Math.abs(candidate.top - rect.top) <= LINE_TOLERANCE_PX);
    if (row) {
      row.left = Math.min(row.left, rect.left);
      row.right = Math.max(row.right, rect.right);
      row.bottom = Math.max(row.bottom, rect.bottom);
    } else {
      rows.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
    }
  }

  return rows.sort((a, b) => a.top - b.top);
}
