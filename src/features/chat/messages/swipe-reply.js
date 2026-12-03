// Motor de gesto swipe-to-reply: factory que encapsula estado y animacion.
// Recibe bubble, hint, companions opcionales y un callback onReply. No toca estado global.
export function createSwipeReply(
  bubble,
  hint,
  { onReply, companions = [], pointerCaptureTarget = bubble },
) {
  const swipeTargets = [bubble, ...companions].filter(Boolean);
  const defaultCaptureTarget = pointerCaptureTarget || bubble;
  let activeCaptureTarget = defaultCaptureTarget;
  const messageItem = bubble.closest(".message");
  // El rail reservado por el layout permite deslizar sin que la burbuja toque el borde.
  const THRESHOLD = 34, MAX_DRAG = 48, LOCK_DIST = 10, V_BIAS = 12;
  const RESTORE_MS = 340, EPS = 2;
  const SHORT_CONTENT_MIN_WIDTH = 48;
  const SHORT_CONTENT_HINT_OFFSET = 8;
  const EASING = "cubic-bezier(0.4, 0, 0.2, 1)", OPACITY = "opacity 160ms ease";
  // El reply se activa deslizando de izquierda a derecha en ambos tipos de
  // mensaje. Todo el cálculo del gesto usa esta misma dirección para que los
  // umbrales, la animación y la flecha permanezcan sincronizados.
  const swipeDirection = 1;
  const isMediaSwipeRow = Boolean(hint.closest(".message__media-swipe-row"));
  const isOverlayTextSwipe = !isMediaSwipeRow
    && Boolean(hint.closest(".message__bubble-row")?.closest(".chat-message-list--overlay"));
  const emojiText = bubble.classList.contains("message__bubble--emoji-only")
    ? bubble.querySelector(".message__text")
    : null;
  const contentText = bubble.querySelector(".message__text");
  const hintFollowRatio = isOverlayTextSwipe ? 0.8 : 0.5;
  const messageOnLeft = isMediaSwipeRow || !(hint.closest(".message")?.classList.contains('message--mine') ?? false);

  let state = "idle", pointerId = null, tracking = false, directionLocked = false;
  let startX = 0, startY = 0, currentDx = 0, currentDy = 0;
  let offset = 0, progress = 0, renderFrameId = 0, animationCleanup = null;
  let shortContentInset = 0;
  let blockClick = false, confirmPulseTimer = null, thresholdReached = false;
  function setSwipeTransform(value) {
    for (const target of swipeTargets) target.style.transform = value;
  }
  function setTransitions(value) {
    for (const target of swipeTargets) target.style.transition = value;
    hint.style.transition = value ? `${value}, ${OPACITY}` : "none";
  }
  function setState(next) {
    if (state === next) return;
    state = next;
    bubble.dataset.replySwipeState = next;
    bubble.classList.toggle('message--swipe-dragging', next === "dragging" || next === "reply-ready");
    bubble.classList.toggle('message--swipe-settling', next === "settling");
  }
  function setThreshold(reached) {
    if (thresholdReached === reached) return;
    thresholdReached = reached;
    bubble.classList.toggle('message--swipe-ready', reached);
    if (reached) setState("reply-ready");
    else if (tracking) setState("dragging");
  }
  function alignMediaHintToImage() {
    if (!isMediaSwipeRow) return;
    const mediaSwipeRow = hint.closest(".message__media-swipe-row");
    const imageStrip = mediaSwipeRow?.querySelector(".message__media-strip");
    const hintWrapper = hint.parentElement;
    if (!mediaSwipeRow || !imageStrip || !hintWrapper) return;

    // El renglón también contiene la hora debajo de la imagen. Tomamos el
    // centro del strip visual para que esa hora no baje el anclaje de la flecha.
    const rowRect = mediaSwipeRow.getBoundingClientRect();
    const imageRect = imageStrip.getBoundingClientRect();
    hintWrapper.style.top = `${imageRect.top + imageRect.height / 2 - rowRect.top}px`;
  }
  function alignAudioHintToPlayer() {
    const hintWrapper = hint.parentElement;
    const mediaSwipeRow = hint.closest(".message__media-swipe-row");
    const bubbleRow = hint.closest(".message__bubble-row");
    const isOverlay = Boolean(hint.closest(".chat-message-list--overlay"));
    const anchorRow = mediaSwipeRow || (!isOverlay ? bubbleRow : null);
    if (!anchorRow || !hintWrapper) return;
    if (mediaSwipeRow?.querySelector(".message__media-strip")) return;

    const audioPlayer = anchorRow.querySelector(".message__audio-player");
    if (!audioPlayer) return;

    // El reproductor puede ser más bajo que su fila por el espacio del mensaje;
    // se centra la flecha sobre el audio visible, no sobre toda la fila.
    const rowRect = anchorRow.getBoundingClientRect();
    const audioRect = audioPlayer.getBoundingClientRect();
    const audioCenterY = audioRect.top + audioRect.height / 2;
    const computedStyle = hintWrapper.ownerDocument.defaultView.getComputedStyle(hintWrapper);
    if (computedStyle.position === "absolute") {
      hintWrapper.style.top = `${audioCenterY - rowRect.top}px`;
      return;
    }

    const wrapperRect = hintWrapper.getBoundingClientRect();
    const wrapperCenterY = wrapperRect.top + wrapperRect.height / 2;
    const currentTop = Number.parseFloat(computedStyle.top) || 0;
    hintWrapper.style.top = `${currentTop + audioCenterY - wrapperCenterY}px`;
  }
  function alignEmojiHintToText() {
    if (!emojiText) return;
    const hintWrapper = hint.parentElement;
    const bubbleRow = hint.closest(".message__bubble-row");
    if (!hintWrapper || !bubbleRow) return;

    // La burbuja emoji-only también contiene la franja de hora. Centrar la
    // flecha respecto del mensaje completo la deja unos píxeles debajo del emoji.
    const textRect = emojiText.getBoundingClientRect();
    const wrapperRect = hintWrapper.getBoundingClientRect();
    const textCenterY = textRect.top + textRect.height / 2;
    const wrapperCenterY = wrapperRect.top + wrapperRect.height / 2;
    const computedStyle = hintWrapper.ownerDocument.defaultView.getComputedStyle(hintWrapper);
    if (computedStyle.position === "absolute") {
      const rowRect = bubbleRow.getBoundingClientRect();
      hintWrapper.style.top = `${textCenterY - rowRect.top}px`;
      return;
    }

    const currentTop = Number.parseFloat(computedStyle.top) || 0;
    hintWrapper.style.top = `${currentTop + textCenterY - wrapperCenterY}px`;
  }
  function queueRender() {
    if (!renderFrameId) renderFrameId = window.requestAnimationFrame(() => {
      renderFrameId = 0;
      offset = Math.max(0, Math.min(offset, MAX_DRAG));
      progress = Math.min(offset / THRESHOLD, 1);
      const hintOpacity = offset <= EPS ? 0 : Math.min(1, 0.14 + progress * 0.86);
      const hintScale = 0.72 + progress * 0.28;
      // La flecha acompaña el hueco que deja la burbuja al desplazarse.
      // En mensajes recibidos queda detrás (a la izquierda); en propios,
      // delante (a la derecha), según el lado del mensaje.
      const hintX = messageOnLeft
        ? -13 + offset * hintFollowRatio
        : 13 + offset * hintFollowRatio;
      setSwipeTransform(offset > 0 ? `translateX(${offset * swipeDirection}px)` : "");
      hint.style.opacity = hintOpacity > 0 ? String(hintOpacity) : "0";
      hint.style.transform = `translate(${hintX + shortContentInset}px, -50%) scale(${hintScale})`;
      setThreshold(offset >= THRESHOLD);
    });
  }
  function resetVisuals() {
    if (renderFrameId) { window.cancelAnimationFrame(renderFrameId); renderFrameId = 0; }
    for (const target of swipeTargets) target.style.transition = target.style.transform = "";
    hint.style.transition = "";
    if (emojiText && hint.parentElement) hint.parentElement.style.top = "";
    hint.style.removeProperty("opacity");
    hint.style.transform = `translate(${messageOnLeft ? -14 : 14}px, -50%) scale(0.72)`;
    bubble.classList.remove('message--swipe-dragging', 'message--swipe-settling', 'message--swipe-ready', 'message--swipe-confirmed');
    thresholdReached = false;
  }
  function cancelAnimation() {
    if (!animationCleanup) return;
    animationCleanup();
    animationCleanup = null;
  }
  function animateTo(target, { duration = RESTORE_MS, easing = EASING, onComplete } = {}) {
    cancelAnimation();
    setState("settling");
    setTransitions(`transform ${duration}ms ${easing}`);
    offset = Math.max(0, Math.min(target, MAX_DRAG));
    queueRender();
    let completed = false;
    const finish = () => {
      if (completed) return;
      completed = true;
      bubble.removeEventListener("transitionend", onEnd);
      window.clearTimeout(fallback);
      bubble.style.transition = hint.style.transition = "";
      animationCleanup = null;
      onComplete?.();
    };
    const onEnd = (event) => { if (event.propertyName === "transform") finish(); };
    const fallback = window.setTimeout(finish, duration + 80);
    bubble.addEventListener("transitionend", onEnd);
    animationCleanup = () => {
      bubble.removeEventListener("transitionend", onEnd);
      window.clearTimeout(fallback);
    };
  }
  function finalize() {
    tracking = directionLocked = false;
    if (pointerId != null && activeCaptureTarget.hasPointerCapture?.(pointerId)) {
      try { activeCaptureTarget.releasePointerCapture(pointerId); } catch { /* liberada */ }
    }
    activeCaptureTarget = defaultCaptureTarget;
    pointerId = null;
    startX = startY = currentDx = currentDy = offset = progress = 0;
    animationCleanup = null;
    messageItem?.classList.remove("message--reply-gesture-active");
    setState("idle");
  }
  function triggerReply() {
    bubble.classList.add('message--swipe-confirmed');
    window.clearTimeout(confirmPulseTimer);
    confirmPulseTimer = window.setTimeout(() => bubble.classList.remove('message--swipe-confirmed'), 180);
    // El gesto ya fue confirmado al soltar; el preview puede empezar a cargar
    // de inmediato mientras la burbuja vuelve visualmente a su posición.
    onReply?.();
    animateTo(0, {
      onComplete: () => {
        resetVisuals();
        finalize();
      },
    });
  }
  function beginSwipe(event) {
    cancelAnimation();
    alignMediaHintToImage();
    alignAudioHintToPlayer();
    alignEmojiHintToText();
    if (contentText) {
      const bubbleRect = bubble.getBoundingClientRect();
      const contentRect = contentText.getBoundingClientRect();
      shortContentInset = contentRect.width < SHORT_CONTENT_MIN_WIDTH
        ? contentRect.left - bubbleRect.left - SHORT_CONTENT_HINT_OFFSET
        : 0;
    } else {
      shortContentInset = 0;
    }
    bubble.classList.remove('message--swipe-confirmed');
    window.clearTimeout(confirmPulseTimer);
    // Capturar en el artículo retargetea el click y rompe enlaces internos.
    activeCaptureTarget = typeof event.target?.setPointerCapture === "function"
      ? event.target
      : defaultCaptureTarget;
    pointerId = event.pointerId;
    tracking = true;
    directionLocked = false;
    startX = event.clientX;
    startY = event.clientY;
    currentDx = currentDy = offset = progress = 0;
    blockClick = false;
    setTransitions("");
    setState("idle");
    // Capture on pointerdown so the first movement is delivered even when the
    // pointer leaves the message bounds immediately (for example, near an edge).
    capturePointer();
  }
  function capturePointer() {
    if (pointerId == null) return;
    try { activeCaptureTarget.setPointerCapture(pointerId); } catch { /* invalida */ }
  }
  function cancelSwipe(shouldAnimate) {
    if (shouldAnimate && offset > 0) {
      animateTo(0, { onComplete: () => { resetVisuals(); finalize(); } });
      return;
    }
    cancelAnimation();
    resetVisuals();
    finalize();
  }
  function updateSwipe(clientX, clientY) {
    if (!tracking) return;
    currentDx = clientX - startX;
    currentDy = clientY - startY;
    if (!directionLocked) {
      const absDx = Math.abs(currentDx), absDy = Math.abs(currentDy);
      if (absDx < LOCK_DIST && absDy < LOCK_DIST) return;
      if (absDy > absDx + V_BIAS) { cancelSwipe(offset > 0); return; }
      if (currentDx * swipeDirection <= 0) { cancelSwipe(false); return; }
      directionLocked = true;
      messageItem?.classList.add("message--reply-gesture-active");
      blockClick = true;
      setState("dragging");
      capturePointer();
    }
    setTransitions("");
    offset = Math.max(0, Math.min(currentDx * swipeDirection, MAX_DRAG));
    queueRender();
  }
  function endSwipe() {
    if (!tracking) { finalize(); return; }
    tracking = false;
    if (!directionLocked) { cancelSwipe(false); return; }
    if (offset >= THRESHOLD) { triggerReply(); return; }
    cancelSwipe(true);
  }
  return {
    beginSwipe, updateSwipe, endSwipe, cancelSwipe,
    get pointerId() { return pointerId; }, get tracking() { return tracking; },
    get offset() { return offset; }, get directionLocked() { return directionLocked; },
    get blockClick() { return blockClick; }, set blockClick(v) { blockClick = v; },
  };
}
