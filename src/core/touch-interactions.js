const TOUCH_POINTER_TYPES = new Set(["touch", "pen"]);
export const TOUCH_LONG_PRESS_DELAY_MS = 520;
const TOUCH_CLICK_HOVER_DURATION_MS = 220;
const TOUCH_MOVE_TOLERANCE_PX = 10;

export function isTouchPointer(event) {
  if (TOUCH_POINTER_TYPES.has(event?.pointerType)) return true;
  if (event?.pointerId == null || event?.pointerType) return false;
  return typeof window !== "undefined"
    && window.matchMedia?.("(hover: none) and (pointer: coarse)").matches === true;
}

/**
 * Emula un estado hover durante una pulsación larga en superficies táctiles.
 * El estado siempre se limpia al soltar, cancelar, mover demasiado el puntero
 * o perder la captura, para no dejar estilos pegados en móviles.
 */
export function wireTouchHover(
  target,
  {
    activeClass = "u-touch-hover",
    selector = null,
    delay = TOUCH_LONG_PRESS_DELAY_MS,
    cancelActiveOnMove = true,
    onActivate,
    onDeactivate,
    eventDocument = target?.ownerDocument || document,
  } = {},
) {
  if (!target) return () => {};

  let pointerId = null;
  let startPoint = null;
  let activeTarget = null;
  let timer = null;
  let active = false;
  let lastTouchUp = null;
  const clickHoverTimers = new Map();

  const resolveTarget = (event) => {
    if (!selector) return target;
    const eventTarget = event.target instanceof Element
      ? event.target
      : event.target?.parentElement;
    const match = eventTarget?.closest?.(selector);
    return match && target.contains(match) ? match : null;
  };

  const clearTimer = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
  };

  const deactivate = (event) => {
    clearTimer();
    pointerId = null;
    startPoint = null;
    if (!active) {
      activeTarget = null;
      return;
    }
    active = false;
    activeTarget?.classList.remove(activeClass);
    activeTarget = null;
    onDeactivate?.(event);
  };

  const activate = (event) => {
    if (pointerId === null || active) return;
    active = true;
    activeTarget?.classList.add(activeClass);
    onActivate?.(event);
  };

  const handlePointerDown = (event) => {
    if (!isTouchPointer(event) || (event.button && event.button !== 0)) return;
    const eventTarget = event.target instanceof Element
      ? event.target
      : event.target?.parentElement;
    if (eventTarget?.closest?.(":disabled, [aria-disabled='true']")) return;
    const nextTarget = resolveTarget(event);
    if (!nextTarget || nextTarget.matches?.(":disabled, [aria-disabled='true']")) return;

    lastTouchUp = null;
    const pendingClickTimer = clickHoverTimers.get(nextTarget);
    if (pendingClickTimer !== undefined) {
      window.clearTimeout(pendingClickTimer);
      clickHoverTimers.delete(nextTarget);
      nextTarget.classList.remove(activeClass);
    }
    deactivate();
    pointerId = event.pointerId;
    activeTarget = nextTarget;
    startPoint = { x: event.clientX, y: event.clientY };
    timer = window.setTimeout(() => {
      if (pointerId === event.pointerId) activate(event);
    }, delay);
  };

  const handlePointerMove = (event) => {
    if (!isTouchPointer(event) || pointerId !== event.pointerId || !startPoint) return;
    const movedX = event.clientX - startPoint.x;
    const movedY = event.clientY - startPoint.y;
    if (
      Math.hypot(movedX, movedY) > TOUCH_MOVE_TOLERANCE_PX
      && (!active || cancelActiveOnMove)
    ) deactivate(event);
  };

  const handlePointerEnd = (event) => {
    if (!isTouchPointer(event) || pointerId !== event.pointerId) return;
    if (event.type === "pointerup") {
      lastTouchUp = { target: activeTarget, timestamp: performance.now() };
    }
    deactivate(event);
  };

  const handleTouchClick = (event) => {
    const clickedTarget = resolveTarget(event);
    if (
      !clickedTarget
      || event.target?.closest?.(":disabled, [aria-disabled='true']")
      || clickedTarget.matches?.(":disabled, [aria-disabled='true']")
    ) return;
    if (!isTouchPointer(event)) {
      lastTouchUp = null;
      return;
    }

    const completedTouchClick = lastTouchUp?.target === clickedTarget
      && performance.now() - lastTouchUp.timestamp < 1000;
    lastTouchUp = null;
    if (!completedTouchClick) return;

    const previousTimer = clickHoverTimers.get(clickedTarget);
    if (previousTimer !== undefined) window.clearTimeout(previousTimer);
    clickedTarget.classList.add(activeClass);
    const clickTimer = window.setTimeout(() => {
      clickedTarget.classList.remove(activeClass);
      clickHoverTimers.delete(clickedTarget);
    }, TOUCH_CLICK_HOVER_DURATION_MS);
    clickHoverTimers.set(clickedTarget, clickTimer);
  };

  target.addEventListener("pointerdown", handlePointerDown);
  target.addEventListener("click", handleTouchClick, true);
  eventDocument.addEventListener("pointermove", handlePointerMove, { passive: true });
  eventDocument.addEventListener("pointerup", handlePointerEnd, { passive: true });
  eventDocument.addEventListener("pointercancel", handlePointerEnd, { passive: true });
  eventDocument.addEventListener("lostpointercapture", handlePointerEnd, { passive: true });

  return () => {
    deactivate();
    clickHoverTimers.forEach((clickTimer, clickTarget) => {
      window.clearTimeout(clickTimer);
      clickTarget.classList.remove(activeClass);
    });
    clickHoverTimers.clear();
    target.removeEventListener("pointerdown", handlePointerDown);
    target.removeEventListener("click", handleTouchClick, true);
    eventDocument.removeEventListener("pointermove", handlePointerMove);
    eventDocument.removeEventListener("pointerup", handlePointerEnd);
    eventDocument.removeEventListener("pointercancel", handlePointerEnd);
    eventDocument.removeEventListener("lostpointercapture", handlePointerEnd);
  };
}
