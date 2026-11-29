import { dom } from "../../../core/dom.js";
import { state } from "../../../core/state.js";
import { formatTime, formatClockTime } from "../../../core/utils.js";
import {
  getPreviousRenderableMessage,
  getFirstRenderableMessage,
  getAdjacentMessageForDate,
  removeContinuationAuthorName,
} from "./chat-message-flow.js";
import { getSystemMessageText, getSystemMessageReplyText, normalizeOwnSystemBody, isEmojiOnlyText, countEmojiGlyphs } from "../system-messages/chat-system-message-text.js";
import { getRenderableMessageImages, getStandaloneLinkUrl, getStandaloneRemoteMediaKind, isStandaloneImageText, appendMessageMedia } from "./chat-message-media.js";
import { appendMessageAudio, getRenderableMessageAudio } from "./message-audio-player.js";
import { extendMessageHitArea, wireMessageInteractions } from "./chat-message-interactions.js";
import { appendMessageContent, truncateText } from "./chat-content-parser.js";
import { isQuoteOnlyMessage } from "./chat-inline-formatting.js";
import { getParticipantAccent } from "./chat-participant-color.js";
import { setReplyTarget, scrollToMessage, scrollToMessageFragment } from "./chat-reply.js";
import { appendReplyMediaLabel, getReplyMediaKind } from "./chat-reply-media.js";
import { watchSystemMessageLayout, fitSystemMessageBubble } from "../system-messages/chat-system-message-layout.js";
import { incrementScrollIndicator } from "./unread-counters.js";
import { scheduleSystemMessageCollapse } from "../system-messages/system-message-groups.js";
import { seekVideoToSeconds } from "./chat-timecode-links.js";
import { createMessageReactionControls } from "./chat-reactions.js";
import { createChatDateSeparator } from "./chat-date-separators.js";
import { createQuotePreviewIcon } from "./chat-quote-preview-icon.js";
import { createReplyArrowIcon } from "./chat-reply-arrow-icon.js";

export function appendMessageNow(container, message, { animateSystemGroups = true, prepend = false } = {}) {
  const isMine = message.from === state.session.clientId;
  // Un lector en el borde superior de una lista scrolleable no está siguiendo
  // los mensajes nuevos, aunque el contenido esté a menos de 120 px del final.
  const wasReadingFromTop = !prepend
    && container.scrollTop <= 1
    && container.scrollHeight > container.clientHeight + 1;
  const authorKey = String(message.from || message.name || "").trim();
  const previousMessage = prepend
    ? getFirstRenderableMessage(container)
    : getPreviousRenderableMessage(container);
  const messageText = String(message?.text || "").trim();
  const standaloneMediaKind = getStandaloneRemoteMediaKind(messageText);
  const messageImages = getRenderableMessageImages(message, messageText);
  const messageAudio = getRenderableMessageAudio(message, messageText);
  const isContinuation = Boolean(
    !message.system &&
    !previousMessage?.classList.contains('message--system') &&
    previousMessage?.dataset.authorId === authorKey,
  );
  const shouldRenderAuthorName = prepend || !isContinuation;
  const hasRenderableText = Boolean(messageText)
    && !isStandaloneImageText(messageText)
    && standaloneMediaKind !== "image"
    && standaloneMediaKind !== "video"
    && standaloneMediaKind !== "audio";
  const hasReply = Boolean(
    message.replyTo?.text ||
    message.replyTo?.image ||
    (Array.isArray(message.replyTo?.images) && message.replyTo.images.length) ||
    message.replyTo?.audio,
  );
  const isStandaloneVideo = !message.system && standaloneMediaKind === "video";
  const hasCombinedImageAndAudio = messageImages.length > 0 && Boolean(messageAudio);
  const isMediaOnly = !message.system
    && Boolean(messageImages.length || messageAudio)
    && !hasReply
    && !hasRenderableText
    && !hasCombinedImageAndAudio
    && !isStandaloneVideo;
  const item = document.createElement("article");
  item.className = `message${isMine ? ' message--mine' : ""}${message.system ? ' message--system' : ""}`;
  item._chatMessage = message;
  item.dataset.messageId = message.id;
  item.dataset.authorId = authorKey;
  item.style.setProperty("--participant-accent", getParticipantAccent(message.name));
  extendMessageHitArea(item, container);

  const meta = document.createElement("div");
  meta.className = 'message__meta';

  const metaName = document.createElement("span");
  metaName.className = 'message__meta-name';
  metaName.textContent = message.name || "Invitado";

  let tsBtn = null;
  let reactionTimeAnchor = null;
  if (message.videoTimestamp != null && !message.system) {
    tsBtn = document.createElement("button");
    tsBtn.type = "button";
    tsBtn.className = 'message__video-ts';
    tsBtn.dataset.tooltip = `Ir al minuto ${formatClockTime(message.videoTimestamp)} del video`;
    tsBtn.removeAttribute("title");
    tsBtn.setAttribute("aria-label", `Saltar a ${formatClockTime(message.videoTimestamp)} en el video`);
    tsBtn.innerHTML = `<span class="message-video-ts__visual"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="8" height="8" aria-hidden="true"><polygon points="5,3 19,12 5,21"/></svg><span class="message-video-ts__time">${formatClockTime(message.videoTimestamp)}</span></span>`;
    tsBtn.addEventListener("click", () => seekVideoToSeconds(message.videoTimestamp));
  }

  if (isMine) {
    if (tsBtn) meta.append(tsBtn);
    if (shouldRenderAuthorName) meta.append(metaName);
  } else {
    if (shouldRenderAuthorName) meta.append(metaName);
    if (tsBtn) meta.append(tsBtn);
  }

  const bubble = document.createElement("div");
  bubble.className = 'message__bubble';
  if (!isMediaOnly && messageAudio) bubble.classList.add("message__bubble--with-audio");
  if (hasCombinedImageAndAudio && !hasRenderableText) {
    bubble.classList.add("message__bubble--with-image-audio");
  }
  const content = document.createElement("div");
  content.className = 'message__content';
  const emojiOnlyCount = countEmojiGlyphs(messageText);
  const isEmojiOnly =
    !message.system &&
    !hasReply &&
    !messageImages.length &&
    !messageAudio &&
    isEmojiOnlyText(messageText);
  if (isEmojiOnly) {
    bubble.classList.add('message__bubble--emoji-only');
    if (emojiOnlyCount > 4) bubble.classList.add('message__bubble--emoji-only-compact');
  }
  if (
    !message.system &&
    !messageImages.length &&
    !messageAudio &&
    !hasReply &&
    hasRenderableText &&
    isQuoteOnlyMessage(messageText)
  ) {
    bubble.classList.add('message__bubble--quote-only');
  }
  const isQuoteOnly = bubble.classList.contains('message__bubble--quote-only');
  const replyTextRow = hasReply && !message.system ? document.createElement("div") : null;
  if (hasReply) {
    bubble.classList.add('message__bubble--with-reply');
    const reply = document.createElement("button");
    reply.type = "button";
    reply.className = 'message__reply';
    const replySystemMessage = message.replyTo.system ? message.replyTo : null;
    const replyAccent = getParticipantAccent(replySystemMessage ? "Aviso del sistema" : message.replyTo.name);
    reply.style.setProperty("--reply-participant-accent", replyAccent);
    const rawReplyLabel = replySystemMessage
      ? getSystemMessageReplyText(
          replySystemMessage,
          replySystemMessage.from === state.session.clientId,
        )
      : String(message.replyTo.text || "").trim();
    const replyLabel =
      rawReplyLabel && !(rawReplyLabel.startsWith("data:image/") && rawReplyLabel.includes("base64,"))
        ? rawReplyLabel
        : message.replyTo.audio
          ? "(Audio)"
          : "(Imagen)";
    const replyName = document.createElement("span");
    replyName.className = "message__reply-name";
    const replyAuthor = document.createElement("span");
    replyAuthor.className = "message__reply-author";
    replyAuthor.textContent = replySystemMessage
      ? "Aviso del sistema"
      : message.replyTo.from === state.session.clientId
        ? "(Vos)"
        : message.replyTo.name || "Invitado";
    replyName.append(replyAuthor);
    const replyBody = document.createElement("span");
    replyBody.className = "message__reply-body";
    const replyMediaKind = getReplyMediaKind(message.replyTo, replyLabel);
    if (message.replyTo.quote?.text) {
      replyBody.classList.add("message__reply-body--quote");
      replyBody.textContent = truncateText(message.replyTo.quote.text, 100);
    } else if (replyMediaKind) {
      replyBody.classList.add("message__reply-body--media");
      appendReplyMediaLabel(replyBody, replyMediaKind);
    } else {
      replyBody.textContent = truncateText(replyLabel, 90);
    }
    if (message.replyTo.quote?.text) {
      const quoteLayout = document.createElement("span");
      quoteLayout.className = "message__reply-quote-layout";
      const quoteIcon = createQuotePreviewIcon(reply.ownerDocument, "message__reply-quote-icon");
      quoteIcon.style.color = replyAccent;
      const quoteCopy = document.createElement("span");
      quoteCopy.className = "message__reply-quote-copy";
      quoteCopy.append(replyName, replyBody);
      quoteLayout.append(quoteIcon, quoteCopy);
      reply.append(quoteLayout);
    } else {
      const replyLayout = document.createElement("span");
      replyLayout.className = "message__reply-arrow-layout";
      const replyIcon = createReplyArrowIcon(reply.ownerDocument, "message__reply-arrow-icon");
      replyIcon.style.color = replyAccent;
      const replyCopy = document.createElement("span");
      replyCopy.className = "message__reply-copy";
      replyCopy.append(replyName, replyBody);
      replyLayout.append(replyIcon, replyCopy);
      reply.append(replyLayout);
    }
    reply.addEventListener("click", () => {
      const quote = message.replyTo.quote;
      if (quote && Number.isFinite(quote.start) && Number.isFinite(quote.end)) {
        scrollToMessageFragment(message.replyTo.id, quote.start, quote.end, container);
      } else {
        scrollToMessage(message.replyTo.id, container);
      }
    });
    content.append(reply);
  }

  if (message.text) {
    if (message.system) {
      bubble.classList.add('message__system-bubble');
      const systemText = document.createElement("span");
      systemText.className = 'message__system-text';

      const exactName = String(message.name || "Invitado").trim();
      const rawText = getSystemMessageText(message, isMine);
      const hasIndirectSpeaker = exactName && rawText.startsWith(`A ${exactName} `);
      const speakerPrefix = hasIndirectSpeaker ? `A ${exactName}` : exactName;
      if (exactName && rawText.startsWith(speakerPrefix)) {
        const bodyText = rawText.slice(speakerPrefix.length).trimStart();
        const ownBodyText = isMine ? normalizeOwnSystemBody(bodyText) : "";
        if (ownBodyText) {
          const body = document.createElement("span");
          body.className = 'message__system-body';
          body.textContent = ownBodyText;
          systemText.append(body);
        } else {
          if (hasIndirectSpeaker) systemText.append(document.createTextNode("A "));
          const systemName = document.createElement("span");
          systemName.className = 'message__system-name';
          systemName.textContent = isMine ? "Tu" : exactName;
          systemText.append(systemName);
          if (bodyText) {
            const body = document.createElement("span");
            body.className = 'message__system-body';
            body.textContent = ` ${bodyText}`;
            systemText.append(body);
          }
        }
      } else {
        systemText.textContent = rawText;
      }
      content.append(systemText);
    } else if (hasRenderableText || isStandaloneVideo) {
      appendMessageContent(replyTextRow || content, isStandaloneVideo ? getStandaloneLinkUrl(messageText) : message.text);
    }
  }

  if (replyTextRow) {
    replyTextRow.className = 'message__reply-text-row';
    content.append(replyTextRow);
  }

  if (!isMediaOnly) {
    appendMessageMedia(content, messageImages);
    if (messageAudio) {
      const audioPlayer = appendMessageAudio(content, messageAudio, message);
      if (audioPlayer && hasRenderableText && !hasReply) {
        content.insertBefore(audioPlayer, content.firstChild);
      }
    }
    if (hasCombinedImageAndAudio) orderCombinedMessageContent(content);
  }
  if (message.system) {
    const lineBefore = document.createElement("span");
    lineBefore.className = 'message__system-line message__system-line--before';
    lineBefore.setAttribute("aria-hidden", "true");
    const lineAfter = document.createElement("span");
    lineAfter.className = 'message__system-line message__system-line--after';
    lineAfter.setAttribute("aria-hidden", "true");
    bubble.append(lineBefore, content, lineAfter);
  } else {
    bubble.append(content);
  }
  if (message.system) {
    const bubbleRow = document.createElement("div");
    bubbleRow.className = 'message__bubble-row message__system-row';
    const hintWrapper = document.createElement("div");
    hintWrapper.className = 'message__swipe-reply-hint-wrapper';
    const hint = document.createElement("span");
    hint.className = 'message__swipe-reply-hint';
    hint.innerHTML =
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><polyline points='9 17 4 12 9 7'/><path d='M20 18v-2a4 4 0 0 0-4-4H4'/></svg>";
    hintWrapper.append(hint);
    bubbleRow.append(bubble, hintWrapper);
    item.append(bubbleRow);

    wireMessageInteractions(bubble, message, hint, {
      setReplyTarget,
      replyInput: container === dom.overlayMessages ? dom.overlayMessageInput : dom.messageInput,
      interactionTarget: item,
      interactionBand: item,
      allowSwipeInsideBubble: true,
    });
  } else if (isMediaOnly) {
    item.classList.add("message--media-only");
    const mediaRow = document.createElement("div");
    mediaRow.className = 'message__media-row';
    const mediaSwipeRow = document.createElement("div");
    mediaSwipeRow.className = 'message__media-swipe-row';
    const hintWrapper = document.createElement("div");
    hintWrapper.className = 'message__swipe-reply-hint-wrapper';
    const hint = document.createElement("span");
    hint.className = 'message__swipe-reply-hint';
    hint.innerHTML =
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><polyline points='9 17 4 12 9 7'/><path d='M20 18v-2a4 4 0 0 0-4-4H4'/></svg>";
    hintWrapper.append(hint);

    const mediaStrip = appendMessageMedia(mediaRow, messageImages, true);
    const audioPlayer = messageAudio ? appendMessageAudio(mediaRow, messageAudio, message) : null;
    if (audioPlayer && !mediaStrip) mediaSwipeRow.classList.add("message__media-swipe-row--audio-only");
    if (shouldRenderAuthorName || tsBtn) item.append(meta);

    const timeAnchor = document.createElement("div");
    timeAnchor.className = 'message__time-anchor';
    const time = document.createElement("div");
    time.className = 'message__time';
    time.textContent = formatTime(message.createdAt);
    timeAnchor.append(time);
    reactionTimeAnchor = timeAnchor;
    if (audioPlayer) {
      timeAnchor.classList.add("message__audio-time-anchor");
      audioPlayer.append(timeAnchor);
    } else {
      mediaRow.append(timeAnchor);
    }
    mediaSwipeRow.append(mediaRow, hintWrapper);
    item.append(mediaSwipeRow);

    const replyInput = container === dom.overlayMessages ? dom.overlayMessageInput : dom.messageInput;
    // La hora y las reacciones siguen la fila de medios; el audio mantiene
    // la hora anclada al reproductor y pone las reacciones en otra franja.
    const swipeTarget = mediaRow;
    const swipeCompanions = [meta];
    wireMessageInteractions(swipeTarget, message, hint, {
      setReplyTarget,
      replyInput,
      companions: swipeCompanions,
      interactionTarget: item,
      interactionBand: item,
      allowSwipeInsideBubble: true,
    });
  } else {
    const timeAnchor = document.createElement("div");
    timeAnchor.className = 'message__time-anchor';

    const time = document.createElement("div");
    time.className = 'message__time';
    time.textContent = formatTime(message.createdAt);
    timeAnchor.append(time);

    if (replyTextRow) {
      const audioPlayer = messageAudio && !hasRenderableText
        ? content.querySelector(":scope > .message__audio-player")
        : null;
      if (audioPlayer) {
        timeAnchor.classList.add("message__audio-time-anchor");
        audioPlayer.append(timeAnchor);
      } else {
        replyTextRow.prepend(timeAnchor);
      }
    } else if (hasCombinedImageAndAudio && !hasRenderableText) {
      const audioPlayer = content.querySelector(":scope > .message__audio-player");
      if (audioPlayer) {
        timeAnchor.classList.add("message__audio-time-anchor");
        audioPlayer.append(timeAnchor);
      } else {
        bubble.insertBefore(timeAnchor, content);
      }
    } else if (messageAudio && hasRenderableText) {
      timeAnchor.classList.add("message__time-anchor--audio-text");
      bubble.insertBefore(timeAnchor, content);
    } else if (isQuoteOnly) {
      timeAnchor.classList.add('message__time-anchor--quote-only');
      bubble.append(timeAnchor);
      reactionTimeAnchor = timeAnchor;
    } else if (isStandaloneVideo) {
      bubble.append(timeAnchor);
      reactionTimeAnchor = timeAnchor;
    } else {
      bubble.insertBefore(timeAnchor, content);
      if (isEmojiOnly) reactionTimeAnchor = timeAnchor;
    }

    const bubbleRow = document.createElement("div");
    bubbleRow.className = `message__bubble-row${isQuoteOnly ? ' message__bubble-row--quote-only' : ''}`;

    const hintWrapper = document.createElement("div");
    hintWrapper.className = 'message__swipe-reply-hint-wrapper';
    const hint = document.createElement("span");
    hint.className = 'message__swipe-reply-hint';
    hint.innerHTML =
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><polyline points='9 17 4 12 9 7'/><path d='M20 18v-2a4 4 0 0 0-4-4H4'/></svg>";
    hintWrapper.append(hint);

    if (isQuoteOnly) {
      bubbleRow.append(bubble, hintWrapper);
    } else {
      bubbleRow.append(bubble, hintWrapper);
    }
    if (shouldRenderAuthorName || tsBtn) item.append(meta);
    item.append(bubbleRow);

    const replyInput = container === dom.overlayMessages ? dom.overlayMessageInput : dom.messageInput;
    wireMessageInteractions(bubble, message, hint, {
      setReplyTarget,
      replyInput,
      companions: [meta],
      interactionTarget: item,
      interactionBand: item,
      allowSwipeInsideBubble: true,
    });
  }
  const reactionTools = createMessageReactionControls(item);
  if (reactionTools) {
    if (reactionTimeAnchor) {
      const audioPlayer = reactionTimeAnchor.closest(".message__audio-player");
      if (audioPlayer) {
        const mediaRow = audioPlayer.closest(".message__media-row");
        (mediaRow || item).append(reactionTools);
      } else {
        item.classList.add("message--reaction-near-time");
        const timeRow = document.createElement("div");
        timeRow.className = "message__time-row";
        reactionTimeAnchor.replaceWith(timeRow);
        timeRow.append(reactionTools, reactionTimeAnchor);
      }
    } else {
      bubble.append(reactionTools);
    }
  }
  const previousDateMessage = getAdjacentMessageForDate(container, prepend);
  const dateSeparator = createChatDateSeparator(message, previousDateMessage);
  if (prepend) {
    container.prepend(item);
    if (dateSeparator) container.insertBefore(dateSeparator, item);
    if (isContinuation) removeContinuationAuthorName(previousMessage);
  } else {
    const trailingDateKey = container.lastElementChild?.classList.contains("chat-date-separator")
      ? container.lastElementChild.dataset.dateKey
      : null;
    if (dateSeparator && dateSeparator.dataset.dateKey !== trailingDateKey) {
      container.append(dateSeparator);
    }
    container.append(item);
    if (!message.system) {
      container.querySelector(".message--reaction-latest")?.classList.remove("message--reaction-latest");
      item.classList.add("message--reaction-latest");
    }
  }
  if (message.system) {
    watchSystemMessageLayout(container);
    fitSystemMessageBubble(item);
  }
  scheduleSystemMessageCollapse(container, {
    animateIncoming: Boolean(message.system) && animateSystemGroups,
  });

  const isOverlay = container === dom.overlayMessages;
  const threshold = 120;
  const distanceFromBottom =
    container.scrollHeight - container.scrollTop - container.clientHeight;
  if (
    !prepend &&
    !document.hidden &&
    (message.from === state.session.clientId || (!wasReadingFromTop && distanceFromBottom <= threshold))
  ) {
    container.scrollTop = container.scrollHeight;
  } else if (!prepend && message.from !== state.session.clientId) {
    incrementScrollIndicator(isOverlay);
  }

  return item;
}

function orderCombinedMessageContent(content) {
  const children = [...content.children];
  const reply = children.find((child) => child.matches(".message__reply"));
  const image = children.find((child) => child.matches(".message__media-strip-shell"));
  const audio = children.find((child) => child.matches(".message__audio-player"));
  if (!image || !audio) return;

  const textAndOtherContent = children.filter((child) => child !== reply && child !== image && child !== audio);
  content.replaceChildren(...[reply, image, audio, ...textAndOtherContent].filter(Boolean));
}
