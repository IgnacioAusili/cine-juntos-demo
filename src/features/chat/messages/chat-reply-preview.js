import { dom } from "../../../core/dom.js";
import { state } from "../../../core/state.js";
import { appendEmojiGraphemes, truncateText } from "./chat-content-parser.js";
import { appendInlineFormattingPreview } from "./chat-inline-formatting.js";
import { getParticipantAccent } from "./chat-participant-color.js";
import { scrollToMessage, scrollToMessageFragment } from "./chat-message-navigation.js";
import { createForeignDocumentIcon } from "../../foreign-lucide-icon.js";
import { appendReplyMediaLabel, getReplyMediaKind } from "./chat-reply-media.js";

let clearReplyTargetCallback = null;
export function configureReplyPreviewOperations({ clearReplyTarget } = {}) { clearReplyTargetCallback = clearReplyTarget || null; }
function clearReplyTargetFromPreview(scope) {
  if (!clearReplyTargetCallback) throw new Error("La vista previa de respuesta requiere la operación de cierre.");
  clearReplyTargetCallback(scope);
}

const pendingReplyPreviewHides = new WeakMap();
const pendingReplyPreviewShow = new WeakMap();
const pendingReplyPreviewAnimations = new WeakMap();
const registeredReplyPreviewContainers = new Map();

export function registerReplyPreviewContainer(scope, container, scrollContainer, onTargetClick = null) {
  if (!scope || !container || !scrollContainer) return () => {};
  const registration = { scope, container, scrollContainer, onTargetClick };
  registeredReplyPreviewContainers.set(scope, registration);
  renderReplyPreview({ scope, animate: false });
  return () => {
    if (registeredReplyPreviewContainers.get(scope) === registration) {
      registeredReplyPreviewContainers.delete(scope);
    }
  };
}

function setReplyPreviewClosing(container, isClosing) {
  const form = container.closest(".message-form");
  if (!form || form.classList.contains('reply-preview--closing') === isClosing) return;
  form.classList.toggle('reply-preview--closing', isClosing);
  if (container === dom.replyPreview || container === dom.overlayReplyPreview) {
    window.dispatchEvent(new Event("chat-reply-preview-layout"));
  }
}

function hideReplyPreviewContainer(container) {
  container.hidden = true;
  setReplyPreviewClosing(container, false);
  container.classList.remove("reply-preview--visible");
  container.innerHTML = "";
  container.style.removeProperty("height");
  container.style.removeProperty("transition");
  container.style.removeProperty("clip-path");
  container.style.removeProperty("padding-top");
  container.style.removeProperty("padding-bottom");
  container.style.removeProperty("--reply-participant-accent");
}

function createReplyPreviewContent(replyTarget, scope, scrollContainer = null, onTargetClick = null) {
  const quote = replyTarget.quote;
  const replyIcon = document.createElement("span");
  replyIcon.className = "reply-preview__icon";
  if (quote?.text) {
    const quoteMarkPath = [
      "M8.8 7.5 C5.7 8.9 4 11 4 13.8 v0.4",
      "c0 2 1.4 3.5 3.3 3.5 c1.8 0 3.2-1.3 3.2-3.1",
      "c0-1.7-1.2-3-2.8-3.2 c0.3-1.7 1.2-3.1 2.7-4.1 L8.8 7.5Z",
    ].join(" ");
    replyIcon.classList.add("reply-preview__icon--quote");
    replyIcon.setAttribute("aria-hidden", "true");
    replyIcon.innerHTML = [
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='currentColor' focusable='false'>",
      `<path d='${quoteMarkPath}'/>`,
      `<path d='${quoteMarkPath}' transform='translate(9 0)'/>`,
      "</svg>",
    ].join("");
  } else {
    replyIcon.innerHTML =
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><polyline points='9 17 4 12 9 7'/><path d='M20 18v-2a4 4 0 0 0-4-4H4'/></svg>";
  }

  const textBtn = document.createElement("button");
  textBtn.type = "button";
  textBtn.className = 'reply-preview__text';
  const replyName = document.createElement("span");
  replyName.className = "reply-preview__name";
  const replyAuthor = document.createElement("span");
  replyAuthor.className = "reply-preview__name-author";
  replyAuthor.textContent = replyTarget.previewName
    || replyTarget.name
    || "Invitado";
  replyName.append(replyAuthor);

  const replyText = String(
    replyTarget.previewText ?? replyTarget.text ?? "",
  ).trim();
  const replyBody = document.createElement("span");
  replyBody.className = "reply-preview__body";
  const replyMediaKind = getReplyMediaKind(replyTarget, replyText);
  if (quote?.text) {
    replyBody.classList.add("reply-preview__body--quote");
    appendQuotePreview(replyBody, truncateText(quote.text, 100));
  } else if (replyMediaKind) {
    replyBody.classList.add("reply-preview__body--media");
    if (replyMediaKind === "image") replyBody.classList.add("reply-preview__body--image");
    appendReplyMediaLabel(replyBody, replyMediaKind);
  } else {
    appendInlineFormattingPreview(replyBody, replyText, appendEmojiGraphemes);
  }
  textBtn.append(replyName, replyBody);
  const preferredScrollContainer = scrollContainer
    || (scope === "overlay" ? dom.overlayMessages : dom.messages);
  textBtn.addEventListener("click", () => {
    const currentTarget = state.chat.replyTargets[scope];
    if (!currentTarget) return;
    if (onTargetClick) {
      onTargetClick(currentTarget);
      return;
    }
    const currentQuote = currentTarget.quote;
    if (currentQuote && Number.isFinite(currentQuote.start) && Number.isFinite(currentQuote.end)) {
      scrollToMessageFragment(
        currentTarget.id,
        currentQuote.start,
        currentQuote.end,
        preferredScrollContainer,
      );
      return;
    }
    scrollToMessage(currentTarget.id, preferredScrollContainer);
  });

  const close = document.createElement("button");
  close.type = "button";
  close.className = 'reply-preview__close';
  close.innerHTML = '<span data-lucide="x" aria-hidden="true"></span>';
  close.setAttribute("aria-label", "Cancelar respuesta");
  close.addEventListener("click", () => clearReplyTargetFromPreview(scope));

  const replyContent = document.createElement("div");
  replyContent.className = 'reply-preview__content';
  replyContent.append(replyIcon, textBtn, close);
  return replyContent;
}

function appendQuotePreview(container, text) {
  const quoteText = document.createElement("span");
  quoteText.className = "reply-quote-text";
  quoteText.textContent = text;
  container.append(quoteText);
}

function hydrateReplyPreviewIcons(container) {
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

export function renderReplyPreview({ animate = true, preserveHeight = false, scope = null } = {}) {
  const getExpandedReplyHeight = (container) => Math.max(container.scrollHeight, 42);
  const cancelPreviewAnimation = (container) => {
    const animation = pendingReplyPreviewAnimations.get(container);
    if (animation) {
      animation.cancel();
      pendingReplyPreviewAnimations.delete(container);
    }
  };
  const showReplyPreview = (container, replyContent) => {
    setReplyPreviewClosing(container, false);
    container.innerHTML = "";
    container.append(replyContent);
    hydrateReplyPreviewIcons(container);
    container.style.height = "0px";
    const targetHeight = getExpandedReplyHeight(container);
    const showFrame = window.requestAnimationFrame(() => {
      pendingReplyPreviewShow.delete(container);
      container.classList.add("reply-preview--visible");
      const animation = container.animate(
        [
          { height: "0px", opacity: 0 },
          { height: `${targetHeight}px`, opacity: 1 },
        ],
        {
          duration: 180,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        },
      );
      pendingReplyPreviewAnimations.set(container, animation);
      animation.onfinish = () => {
        if (pendingReplyPreviewAnimations.get(container) !== animation) return;
        pendingReplyPreviewAnimations.delete(container);
        container.style.height = `${targetHeight}px`;
        animation.cancel();
      };
      animation.oncancel = () => {
        if (pendingReplyPreviewAnimations.get(container) !== animation) return;
        pendingReplyPreviewAnimations.delete(container);
      };
    });
    pendingReplyPreviewShow.set(container, showFrame);
  };

  [
    { container: dom.replyPreview, scope: "external", scrollContainer: dom.messages },
    { container: dom.overlayReplyPreview, scope: "overlay", scrollContainer: dom.overlayMessages },
    ...registeredReplyPreviewContainers.values(),
  ].forEach(({ container, scope: containerScope, scrollContainer, onTargetClick }) => {
    if (scope && scope !== containerScope) return;
    if (!container) return;
    const replyTarget = state.chat.replyTargets[containerScope];
    const previousHideTimer = pendingReplyPreviewHides.get(container);
    if (previousHideTimer != null) {
      window.clearTimeout(previousHideTimer);
      pendingReplyPreviewHides.delete(container);
    }
    cancelPreviewAnimation(container);
    const previousShowFrame = pendingReplyPreviewShow.get(container);
    if (previousShowFrame != null) {
      window.cancelAnimationFrame(previousShowFrame);
      pendingReplyPreviewShow.delete(container);
    }

    const visibleHeight =
      !container.hidden && container.classList.contains("reply-preview--visible")
        ? container.getBoundingClientRect().height
        : 0;
    const currentHeight = preserveHeight ? visibleHeight : 0;
    if (!replyTarget) {
      const hideReplyPreview = () => {
        hideReplyPreviewContainer(container);
      };

      if (container.hidden && !container.classList.contains("reply-preview--visible")) {
        setReplyPreviewClosing(container, false);
        container.innerHTML = "";
        container.style.removeProperty("--reply-participant-accent");
        return;
      }

      if (!animate) {
        hideReplyPreview();
        return;
      }

      // El formulario libera su reserva al mismo tiempo que empieza a
      // contraerse el preview; no esperamos a ocultarlo por completo.
      setReplyPreviewClosing(container, true);
      container.style.setProperty("transition", "none");
      const startHeight = container.getBoundingClientRect().height;
      const currentStyles = getComputedStyle(container);
      const startPaddingTop = currentStyles.paddingTop;
      const startPaddingBottom = currentStyles.paddingBottom;
      container.style.height = `${startHeight}px`;
      const animation = container.animate(
        [
          {
            height: `${startHeight}px`,
            paddingTop: startPaddingTop,
            paddingBottom: startPaddingBottom,
            opacity: 1,
          },
          {
            height: "0px",
            paddingTop: "0px",
            paddingBottom: "0px",
            opacity: 0,
          },
        ],
        {
          duration: 180,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        },
      );
      pendingReplyPreviewAnimations.set(container, animation);
      let hideTimer = null;
      const finishClose = () => {
        if (state.chat.replyTargets[containerScope]) return;
        if (hideTimer != null) {
          window.clearTimeout(hideTimer);
          pendingReplyPreviewHides.delete(container);
          hideTimer = null;
        }
        if (pendingReplyPreviewAnimations.get(container) === animation) {
          pendingReplyPreviewAnimations.delete(container);
        }
        animation.onfinish = null;
        animation.oncancel = null;
        animation.cancel();
        hideReplyPreview();
      };
      animation.onfinish = finishClose;
      animation.oncancel = () => {
        if (pendingReplyPreviewAnimations.get(container) !== animation) return;
        pendingReplyPreviewAnimations.delete(container);
      };
      hideTimer = window.setTimeout(finishClose, 200);
      pendingReplyPreviewHides.set(container, hideTimer);
      return;
    }

    container.style.removeProperty("transition");
    container.style.setProperty(
      "--reply-participant-accent",
      getParticipantAccent(replyTarget.system ? "Aviso del sistema" : replyTarget.name),
    );
    const nextReplyContent = createReplyPreviewContent(
      replyTarget,
      containerScope,
      scrollContainer,
      onTargetClick,
    );
    container.hidden = false;

    if (!animate) {
      container.innerHTML = "";
      container.append(nextReplyContent);
      hydrateReplyPreviewIcons(container);
      container.style.setProperty("transition", "none");
      container.classList.add("reply-preview--visible");
      if (visibleHeight > 0) {
        container.style.height = `${visibleHeight}px`;
      } else {
        container.style.height = `${getExpandedReplyHeight(container)}px`;
      }
      void container.offsetHeight;
      container.style.removeProperty("transition");
      return;
    }

    if (currentHeight > 0) {
      container.style.height = `${currentHeight}px`;
      container.classList.add("reply-preview--visible");
      const exitAnimation = container.animate(
        [
          { height: `${currentHeight}px`, opacity: 1 },
          { height: "0px", opacity: 0 },
        ],
        {
          duration: 180,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        },
      );
      pendingReplyPreviewAnimations.set(container, exitAnimation);
      exitAnimation.onfinish = () => {
        if (pendingReplyPreviewAnimations.get(container) !== exitAnimation) return;
        pendingReplyPreviewAnimations.delete(container);
        exitAnimation.cancel();
        if (!state.chat.replyTargets[containerScope]) return;
        showReplyPreview(container, nextReplyContent);
      };
      exitAnimation.oncancel = () => {
        if (pendingReplyPreviewAnimations.get(container) !== exitAnimation) return;
        pendingReplyPreviewAnimations.delete(container);
      };
      return;
    }

    showReplyPreview(container, nextReplyContent);
  });
}
