import { dom } from "../../../core/dom.js";
import { isPinnedToBottom, queuePinnedChatScrollSync } from "../dock/chat-scroll-sync.js";
import { wireChatScrollbar, syncChatScrollbar, syncComposerScrollbar } from "./chat-scrollbar.js";

const floatingComposerObservers = new WeakMap();

const CHAT_MESSAGE_BOTTOM_GAP = 18;

const CHAT_OVERLAY_MESSAGE_BOTTOM_GAP = 16;

const CHAT_RESERVE_TRANSITION_MS = 180;

export function autoResizeMessageInput(input, options = {}) {
  const isOverlay = options.isOverlay ?? input === dom.overlayMessageInput;
  const messagesContainer = options.messagesContainer
    ?? (isOverlay ? dom.overlayMessages : dom.messages);
  const syncPinnedScroll = options.syncPinnedScroll ?? true;
  const inputWindow = input.ownerDocument.defaultView || window;
  const wasPinnedToBottom = isPinnedToBottom(messagesContainer);

  const maxHeight = isOverlay ? 86 : 118;
  const wrapper = input.closest('.message-form__input-wrapper');
  const isEmptyRichEditor = input.isContentEditable
    && !input.textContent.replaceAll("\u200B", "");

  // Chromium leaves a <br> in an emptied contenteditable after select-all +
  // delete. It has no text, but prevents :empty from restoring the placeholder
  // and can be measured as an extra line at narrow composer widths. The
  // placeholder itself must not trigger the multiline state either.
  if (isEmptyRichEditor && input.childNodes.length) {
    const hadFocus = input.ownerDocument.activeElement === input;
    input.replaceChildren();
    if (hadFocus) {
      const range = input.ownerDocument.createRange();
      range.selectNodeContents(input);
      range.collapse(true);
      const selection = input.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }

  // Medir desde el estado compacto evita que un padding de la última edición
  // mantenga expandido un campo ya vacío. El mínimo se toma del CSS activo
  // para respetar los distintos docks y breakpoints.
  if (wrapper) {
    wrapper.dataset.expanded = "false";
  }
  const computedMinHeight = Number.parseFloat(inputWindow.getComputedStyle(input).minHeight);
  const minHeight = Number.isFinite(computedMinHeight)
    ? computedMinHeight
    : (isOverlay ? 30 : 36);
  input.style.height = `${minHeight}px`;
  // El padding y el interlineado cambian al expandirse, así que esta primera
  // medición decide el estado y la segunda obtiene la altura con sus métricas.
  const shouldExpand = !isEmptyRichEditor && input.scrollHeight > minHeight + 4;
  if (wrapper) {
    wrapper.dataset.expanded = String(shouldExpand);
  }

  const contentHeight = isEmptyRichEditor ? minHeight : input.scrollHeight;
  input.style.height = `${Math.min(Math.max(contentHeight, minHeight), maxHeight)}px`;
  input.scrollTop = shouldExpand ? input.scrollHeight : 0;
  syncComposerScrollbar(input);
  if (syncPinnedScroll) {
    queuePinnedChatScrollSync(messagesContainer, isOverlay, wasPinnedToBottom);
  } else if (wasPinnedToBottom && messagesContainer) {
    inputWindow.requestAnimationFrame(() => {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    });
  }
}

export function wireFloatingComposerLayout() {
  [dom.messageForm, dom.overlayMessageForm].forEach((form) => {
    if (!form || floatingComposerObservers.has(form)) return;

    const container = form.closest(".chat-area, .player-chat");
    if (!container) return;
    const messagesContainer = form === dom.overlayMessageForm ? dom.overlayMessages : dom.messages;
    const messagesWrap = messagesContainer?.closest('.chat-message-list-shell');
    const inputWrapper = form.querySelector('.message-form__input-wrapper');
    wireChatScrollbar(messagesContainer);
    let reserveAnimationFrame = 0;
    let currentMessageReserve = null;

    const setMessageReserve = (value, keepAtBottom) => {
      const nextValue = Math.max(0, value);
      currentMessageReserve = nextValue;
      container.style.setProperty("--chat-message-bottom-reserve", `${nextValue}px`);
      if (keepAtBottom) {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
      }
    };

    const animateMessageReserve = (targetValue, keepAtBottom, startValueOverride = null) => {
      if (reserveAnimationFrame) {
        window.cancelAnimationFrame(reserveAnimationFrame);
        reserveAnimationFrame = 0;
      }

      const startValue = startValueOverride ?? currentMessageReserve;
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      if (
        startValue == null
        || Math.abs(startValue - targetValue) < 0.5
        || reducedMotion
      ) {
        setMessageReserve(targetValue, keepAtBottom);
        return;
      }

      const startedAt = performance.now();
      const tick = (now) => {
        const progress = Math.min(1, (now - startedAt) / CHAT_RESERVE_TRANSITION_MS);
        const easedProgress = 1 - ((1 - progress) ** 3);
        const value = startValue + ((targetValue - startValue) * easedProgress);
        setMessageReserve(value, keepAtBottom);
        if (progress < 1) {
          reserveAnimationFrame = window.requestAnimationFrame(tick);
        } else {
          reserveAnimationFrame = 0;
        }
      };
      reserveAnimationFrame = window.requestAnimationFrame(tick);
    };

    const updateReserve = () => {
      const wasPinnedToBottom = isPinnedToBottom(messagesContainer);
      const formRect = form.getBoundingClientRect();
      const reserve = Math.ceil(formRect.height);
      const computedStyle = window.getComputedStyle(form);
      const bottomGap = Math.max(0, Math.round(Number.parseFloat(computedStyle.bottom) || 0));
      const messageGap = form === dom.overlayMessageForm
        ? CHAT_OVERLAY_MESSAGE_BOTTOM_GAP
        : CHAT_MESSAGE_BOTTOM_GAP;
      const messageReserve = reserve + bottomGap + 2 + messageGap;
      if (messagesWrap && inputWrapper) {
        const messagesWrapRect = messagesWrap.getBoundingClientRect();
        const inputRect = inputWrapper.getBoundingClientRect();
        const replyPreviewOffset = Math.max(
          6,
          Math.ceil(formRect.bottom - inputRect.top + 6),
        );
        form.style.setProperty(
          "--reply-preview-offset",
          `${replyPreviewOffset}px`,
        );
        const visualEnd = Math.max(0, Math.round(inputRect.top - messagesWrapRect.top));
        messagesWrap.style.setProperty("--chat-scrollbar-visual-end", `${visualEnd}px`);
        syncChatScrollbar(messagesContainer);
      }
      container.style.setProperty("--chat-composer-reserve", `${reserve}px`);
      const inlineMessageReserve = Number.parseFloat(
        container.style.getPropertyValue("--chat-message-bottom-reserve"),
      );
      animateMessageReserve(
        messageReserve,
        wasPinnedToBottom,
        Number.isFinite(inlineMessageReserve) ? inlineMessageReserve : null,
      );
    };

    let reserveFrame = 0;
    const scheduleReserveUpdate = () => {
      if (form === dom.messageForm && dom.sessionView?.classList.contains('session-view--chat-layout-transitioning')) return;
      if (reserveFrame) return;
      reserveFrame = window.requestAnimationFrame(() => {
        reserveFrame = 0;
        updateReserve();
      });
    };
    const observer = new ResizeObserver(scheduleReserveUpdate);
    const syncReplyPreviewReserve = () => {
      if (reserveFrame) {
        window.cancelAnimationFrame(reserveFrame);
        reserveFrame = 0;
      }
      updateReserve();
    };

    floatingComposerObservers.set(form, observer);
    observer.observe(form);
    if (inputWrapper) observer.observe(inputWrapper);
    window.addEventListener("resize", scheduleReserveUpdate, { passive: true });
    window.addEventListener("chat-reply-preview-layout", syncReplyPreviewReserve, { passive: true });
    if (form === dom.messageForm) {
      window.addEventListener("chat-layout-settled", scheduleReserveUpdate, { passive: true });
    }
    updateReserve();
  });
}

function observeComposerWidth(input) {
  const shell = input?.closest('.message-form__textarea-shell');
  if (!input || !shell || input.dataset.composerWidthObserverBound === "true") return;
  input.dataset.composerWidthObserverBound = "true";

  const resize = () => autoResizeMessageInput(input);
  const resizeAfterFullscreen = () => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(resize);
    });
  };
  document.addEventListener("fullscreenchange", resizeAfterFullscreen, { passive: true });
  window.addEventListener("chat-layout-settled", resize, { passive: true });
  if (typeof ResizeObserver !== "function") {
    window.addEventListener("resize", resize, { passive: true });
    return;
  }

  let previousWidth = shell.getBoundingClientRect().width;
  let resizeTimer = 0;
  const observer = new ResizeObserver(([entry]) => {
    const nextWidth = entry?.contentRect?.width;
    if (!Number.isFinite(nextWidth) || Math.abs(nextWidth - previousWidth) < 0.5) return;

    previousWidth = nextWidth;
    window.clearTimeout(resizeTimer);
    // El ancho puede animarse durante el cambio de dock. Medir al final evita
    // dejar la altura calculada para la superficie anterior.
    resizeTimer = window.setTimeout(() => {
      resizeTimer = 0;
      resize();
    }, 60);
  });
  observer.observe(shell);
}


[dom.messageInput, dom.overlayMessageInput].forEach(observeComposerWidth);
