const VOLUME_OPEN_CLASS = 'player-volume-group--slider-open';
export const VOLUME_VERTICAL_DENSITIES = new Set(["volume", "compact", "scroll"]);
export const MOBILE_VIEWPORT_QUERY = "(max-width: 680px), (hover: none) and (pointer: coarse)";
const VOLUME_SHOW_DELAY_MS = 500;
const VOLUME_DESKTOP_HIDE_DELAY_MS = 250;
const VOLUME_MOBILE_HIDE_DELAY_MS = 3200;

const observedDocuments = new WeakSet();
const hideTimers = new WeakMap();
const showTimers = new WeakMap();
const groupLayoutCallbacks = new WeakMap();

export function shouldToggleMuteFromVolumeButton(group) {
  if (!isVolumeSliderVertical(group)) return true;

  const view = group.ownerDocument.defaultView || window;
  const isDesktopHover = view.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  cancelPendingVolumeButtonAction(group);
  if (isDesktopHover) {
    closeVolumeSlider(group);
    return true;
  }

  if (group.classList.contains(VOLUME_OPEN_CLASS)) closeVolumeSlider(group);
  else openVolumeSlider(group);
  return false;
}

export function isVolumeSliderVertical(group) {
  const bar = group?.closest(".player-controls-bar");
  const barDensity = bar?.dataset.controlDensity;
  if (barDensity) return VOLUME_VERTICAL_DENSITIES.has(barDensity);
  return group?.dataset.volumeSliderLayout === "vertical"
    || false;
}

export function wirePlayerVolumeDocumentInteractions(doc) {
  if (!doc || observedDocuments.has(doc)) return;
  observedDocuments.add(doc);
  let suppressedClickTarget = null;
  let suppressedClickTimer = null;
  let suppressedPointerId = null;
  let suppressedPointerStart = null;
  let suppressedPointerMoved = false;

  const clearSuppressedClick = () => {
    suppressedClickTarget = null;
    suppressedPointerId = null;
    suppressedPointerStart = null;
    suppressedPointerMoved = false;
    if (suppressedClickTimer != null) {
      (doc.defaultView || window).clearTimeout(suppressedClickTimer);
      suppressedClickTimer = null;
    }
  };

  const suppressOutsideClick = (target, pointerId, event) => {
    suppressedClickTarget = target;
    suppressedPointerId = pointerId ?? null;
    suppressedPointerStart = {
      x: event.clientX,
      y: event.clientY,
    };
    suppressedPointerMoved = false;
    if (suppressedClickTimer != null) {
      (doc.defaultView || window).clearTimeout(suppressedClickTimer);
    }
    suppressedClickTimer = (doc.defaultView || window).setTimeout(() => {
      clearSuppressedClick();
    }, 700);
  };

  const isSuppressedTarget = (target) => suppressedClickTarget
    && (target === suppressedClickTarget
      || suppressedClickTarget.contains?.(target)
      || target?.contains?.(suppressedClickTarget));

  const consumeSuppressedEvent = (event) => {
    if (!suppressedClickTarget) return false;
    const isPointerEnd = event.type === "pointerup";
    if (isPointerEnd) {
      if (suppressedPointerId == null || event.pointerId !== suppressedPointerId) return false;
      if (suppressedPointerMoved) {
        // Un arrastre iniciado fuera del slider no debe quedar bloqueado ni
        // dejar un estado pendiente que consuma un click posterior.
        clearSuppressedClick();
        return false;
      }
      suppressedPointerId = null;
      suppressedPointerStart = null;
    } else if (!isSuppressedTarget(event.target)) {
      return false;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "click") clearSuppressedClick();
    return true;
  };

  doc.addEventListener("pointerdown", (event) => {
    let closedAny = false;
    doc.querySelectorAll?.(".player-volume-group").forEach((group) => {
      if (group.contains(event.target)) return;
      cancelPendingVolumeButtonAction(group);
      if (!group.classList.contains(VOLUME_OPEN_CLASS)) return;
      closeVolumeSlider(group);
      closedAny = true;
    });
    if (!closedAny) return;
    const view = doc.defaultView || window;
    const isMobileViewport = view.matchMedia?.(MOBILE_VIEWPORT_QUERY).matches;
    if (!isMobileViewport) return;
    suppressOutsideClick(event.target, event.pointerId, event);
    // No interrumpir el pointerdown: si el gesto continúa como arrastre,
    // la página necesita recibirlo para poder desplazarse. El toque corto
    // se consume más tarde, en pointerup/click, una vez que sabemos que no
    // hubo movimiento.
  }, true);
  doc.addEventListener("pointermove", (event) => {
    if (suppressedPointerId == null || event.pointerId !== suppressedPointerId) return;
    const start = suppressedPointerStart;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
      suppressedPointerMoved = true;
    }
  }, true);
  doc.addEventListener("pointerup", consumeSuppressedEvent, true);
  doc.addEventListener("pointercancel", (event) => {
    if (suppressedPointerId == null || event.pointerId !== suppressedPointerId) return;
    clearSuppressedClick();
  }, true);
  doc.addEventListener("click", (event) => {
    consumeSuppressedEvent(event);
  }, true);
  doc.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    doc.querySelectorAll?.(".player-volume-group").forEach(cancelPendingVolumeButtonAction);
    doc.querySelectorAll?.(`.${VOLUME_OPEN_CLASS}`).forEach(closeVolumeSlider);
  }, true);
  const repositionOpenPopups = () => {
    doc.querySelectorAll?.(`.player-volume-group.${VOLUME_OPEN_CLASS}[data-volume-slider-layout="vertical"]`)
      .forEach(positionVolumeSlider);
  };
  doc.addEventListener("scroll", repositionOpenPopups, true);
  (doc.defaultView || window).addEventListener("resize", repositionOpenPopups, { passive: true });
}

export function wirePlayerVolumeGroupInteractions(group, { scheduleLayout, syncArrowVisibility }) {
  const input = group.querySelector('.player-volume-group__input');
  groupLayoutCallbacks.set(group, { scheduleLayout, syncArrowVisibility });
  let activeSliderPointerId = null;
  const button = group.querySelector(".video-control-button");
  const slider = group.querySelector(".player-volume-group__slider");

  group.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    clearHideTimer(group);
    if (isVolumeSliderVertical(group)) scheduleShow(group);
  });
  group.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "mouse") return;
    clearShowTimer(group);
    if (activeSliderPointerId != null) return;
    if (group.classList.contains(VOLUME_OPEN_CLASS)) {
      scheduleHide(group, VOLUME_DESKTOP_HIDE_DELAY_MS);
    }
  });
  button?.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") clearHideTimer(group);
  });
  slider?.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") clearHideTimer(group);
  });
  slider?.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "mouse" || activeSliderPointerId != null) return;
    if (group.classList.contains(VOLUME_OPEN_CLASS)) {
      scheduleHide(group, VOLUME_DESKTOP_HIDE_DELAY_MS);
    }
  });
  group.addEventListener("focusout", (event) => {
    if (!isVolumeSliderVertical(group)) return;
    if (event.relatedTarget && group.contains(event.relatedTarget)) return;
    if (activeSliderPointerId == null && group.classList.contains(VOLUME_OPEN_CLASS)) {
      scheduleHide(group);
    }
  });

  group.addEventListener("focusin", (event) => {
    if (event.target !== input) return;
    if (isVolumeSliderVertical(group)) openVolumeSlider(group);
  });
  group.addEventListener("input", () => {
    if (isVolumeSliderVertical(group)) clearHideTimer(group);
  });
  input?.addEventListener("pointerdown", (event) => {
    if (!isVolumeSliderVertical(group)) return;
    cancelPendingVolumeButtonAction(group);
    activeSliderPointerId = event.pointerId;
    openVolumeSlider(group);
    clearHideTimer(group);
    try {
      input.setPointerCapture?.(event.pointerId);
    } catch {
      // Algunos navegadores rechazan la captura en eventos sintéticos o
      // cuando el puntero ya fue liberado; el slider sigue funcionando igual.
    }
  });
  input?.addEventListener("pointermove", (event) => {
    if (activeSliderPointerId !== event.pointerId) return;
    event.preventDefault();
    clearHideTimer(group);
  }, { passive: false });
  const releaseSliderPointer = (event) => {
    if (activeSliderPointerId !== event.pointerId) return;
    activeSliderPointerId = null;
    if (input?.hasPointerCapture?.(event.pointerId)) {
      input.releasePointerCapture(event.pointerId);
    }
    if (event.pointerType !== "mouse") scheduleHide(group);
  };
  input?.addEventListener("pointerup", releaseSliderPointer);
  input?.addEventListener("pointercancel", releaseSliderPointer);
  group.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "mouse"
      && group.classList.contains(VOLUME_OPEN_CLASS)
      && activeSliderPointerId == null) {
      // En pantallas táctiles no hay hover que mantenga abierto el panel.
      scheduleHide(group);
    }
  });
  group.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeVolumeSlider(group);
      return;
    }
    if (group.classList.contains(VOLUME_OPEN_CLASS)) clearHideTimer(group);
  });
}

function openVolumeSlider(group) {
  if (!isVolumeSliderVertical(group)) return;
  clearShowTimer(group);
  clearHideTimer(group);
  positionVolumeSlider(group);
  group.classList.add(VOLUME_OPEN_CLASS);
  group.querySelector(".video-control-button")?.setAttribute("aria-expanded", "true");
  syncGroupArrowVisibility(group);
  groupLayoutCallbacks.get(group)?.scheduleLayout?.();
  syncVolumeButtonLabel(group);
  const view = group.ownerDocument.defaultView || window;
  const hasMouseHover = view.matchMedia?.("(hover: hover) and (pointer: fine)").matches
    && group.matches(":hover");
  const activeElement = group.ownerDocument.activeElement;
  const sliderHasFocus = activeElement === group.querySelector('.player-volume-group__input');
  if (!hasMouseHover && !sliderHasFocus) scheduleHide(group);
}

export function cancelPendingVolumeButtonAction(group) {
  clearShowTimer(group);
}

export function closeVolumeSlider(group) {
  clearShowTimer(group);
  clearHideTimer(group);
  group.classList.remove(VOLUME_OPEN_CLASS);
  syncGroupArrowVisibility(group);
  group.querySelector(".video-control-button")?.setAttribute("aria-expanded", "false");
  syncVolumeButtonLabel(group);
  const active = group.ownerDocument.activeElement;
  if (active && active !== group.querySelector(".video-control-button") && group.contains(active)) active.blur();
}

export function syncVolumeButtonLabel(group) {
  const button = group.querySelector(".video-control-button");
  if (!button) return;
  const opensVolumeSlider = isVolumeSliderVertical(group);
  if (!opensVolumeSlider
    && button.getAttribute("aria-label") !== "Ajustar volumen"
    && button.dataset.tooltip !== "Ajustar volumen") return;
  const isMuted = Boolean(group.closest(".player-frame")?.querySelector("video")?.muted)
    || Number(group.closest(".player-frame")?.querySelector("video")?.volume) === 0;
  const label = opensVolumeSlider
    ? "Ajustar volumen"
    : isMuted ? "Activar sonido (M)" : "Silenciar (M)";
  button.setAttribute("aria-label", label);
  button.dataset.tooltip = label;
  button.removeAttribute("title");
}

function scheduleHide(group, delay = getVolumeHideDelay(group)) {
  clearHideTimer(group);
  const view = group.ownerDocument.defaultView || window;
  hideTimers.set(group, view.setTimeout(() => closeVolumeSlider(group), delay));
}

function getVolumeHideDelay(group) {
  const view = group.ownerDocument.defaultView || window;
  const isMobileInteraction = view.matchMedia?.(MOBILE_VIEWPORT_QUERY).matches;
  return isMobileInteraction ? VOLUME_MOBILE_HIDE_DELAY_MS : VOLUME_DESKTOP_HIDE_DELAY_MS;
}

function scheduleShow(group) {
  clearShowTimer(group);
  const view = group.ownerDocument.defaultView || window;
  showTimers.set(group, view.setTimeout(() => {
    showTimers.delete(group);
    openVolumeSlider(group);
  }, VOLUME_SHOW_DELAY_MS));
}

function clearShowTimer(group) {
  const timer = showTimers.get(group);
  if (timer == null) return;
  (group.ownerDocument.defaultView || window).clearTimeout(timer);
  showTimers.delete(group);
}

function clearHideTimer(group) {
  const timer = hideTimers.get(group);
  if (timer == null) return;
  const view = group.ownerDocument.defaultView || window;
  view.clearTimeout(timer);
  hideTimers.delete(group);
}

function positionVolumeSlider(group) {
  if (!isVolumeSliderVertical(group)) return;
  const view = group.ownerDocument.defaultView || window;
  const popup = group.querySelector(".player-volume-group__slider");
  const groupRect = group.getBoundingClientRect();
  const popupHeight = popup?.getBoundingClientRect().height || 74;
  const popupGap = 8;
  let clipTop = 0;
  let clipBottom = view.innerHeight;

  for (let ancestor = group.parentElement; ancestor && ancestor !== group.ownerDocument.body; ancestor = ancestor.parentElement) {
    const style = view.getComputedStyle(ancestor);
    if (!/^(auto|scroll|hidden|clip)$/.test(style.overflowY)) continue;
    const rect = ancestor.getBoundingClientRect();
    const contentTop = rect.top + ancestor.clientTop;
    clipTop = Math.max(clipTop, contentTop);
    clipBottom = Math.min(clipBottom, contentTop + ancestor.clientHeight);
  }

  const spaceAbove = groupRect.top - clipTop - popupGap;
  const spaceBelow = clipBottom - groupRect.bottom - popupGap;
  const placement = spaceAbove >= popupHeight
    ? "top"
    : spaceBelow >= popupHeight
      ? "bottom"
      : spaceAbove >= spaceBelow ? "top" : "bottom";
  group.dataset.volumeSliderPlacement = placement;
}

export function isVolumeSliderOpen(group) {
  return group.classList.contains(VOLUME_OPEN_CLASS);
}

function syncGroupArrowVisibility(group) {
  groupLayoutCallbacks.get(group)?.syncArrowVisibility?.();
}
