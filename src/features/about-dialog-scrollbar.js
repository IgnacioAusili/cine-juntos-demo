import { dom } from "../core/dom.js";

const TRACK_SELECTOR = '.about-dialog__scrollbar';
const THUMB_SELECTOR = '.about-dialog__scrollbar-thumb';
const ARROW_SELECTOR = '.about-dialog__scrollbar-arrow';
const HEADER_SELECTOR = '.about-dialog__fixed-header';
const CONTENT_SELECTOR = '.about-dialog__content';
const MOBILE_LAYOUT_QUERY = '(max-width: 680px)';
const SCROLL_RANGE_TOLERANCE = 1;

function syncScrollArea(card, content) {
  const isMobileLayout = window.matchMedia(MOBILE_LAYOUT_QUERY).matches;
  const scrollArea = isMobileLayout ? card : content;
  const inactiveScrollArea = isMobileLayout ? content : card;
  inactiveScrollArea.scrollTop = 0;
  inactiveScrollArea.classList.remove('about-dialog__scroll-area--cannot-scroll');
  inactiveScrollArea.style.removeProperty('overflow-y');

  const maxScroll = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight);
  const scrollAreaRect = scrollArea.getBoundingClientRect();
  const visibleTop = scrollAreaRect.top + scrollArea.clientTop;
  const visibleBottom = visibleTop + scrollArea.clientHeight;
  const contentElements = isMobileLayout ? card.children : content.children;
  const contentExtendsPastVisibleArea = [...contentElements].some((element) => {
    const rect = element.getBoundingClientRect();
    return rect.top < visibleTop - SCROLL_RANGE_TOLERANCE
      || rect.bottom > visibleBottom + SCROLL_RANGE_TOLERANCE;
  });
  const canScroll = maxScroll > SCROLL_RANGE_TOLERANCE && contentExtendsPastVisibleArea;

  if (canScroll) {
    scrollArea.classList.remove('about-dialog__scroll-area--cannot-scroll');
    scrollArea.style.removeProperty('overflow-y');
  } else {
    scrollArea.scrollTop = 0;
    scrollArea.classList.add('about-dialog__scroll-area--cannot-scroll');
  }

  return { isMobileLayout, canScroll, maxScroll, scrollArea };
}

function syncScrollbar(dialog, card, content, header, track, thumb) {
  if (!dialog.open) {
    track.hidden = true;
    return;
  }

  const scrollState = syncScrollArea(card, content);
  const dialogTop = dialog.getBoundingClientRect().top;
  const headerBottom = header.getBoundingClientRect().bottom;
  const dialogBorderTop = Number.parseFloat(getComputedStyle(dialog).borderTopWidth) || 0;
  const trackTop = Math.max(0, headerBottom - dialogTop - dialogBorderTop + 2);
  track.style.setProperty('--about-dialog-scrollbar-top', `${trackTop}px`);

  track.hidden = !scrollState.canScroll;
  if (track.hidden) return;

  const trackHeight = track.clientHeight;
  const arrowSpace = Number.parseFloat(
    getComputedStyle(track).getPropertyValue('--about-dialog-scrollbar-arrow-space')
  ) || 0;
  const availableTrackHeight = Math.max(0, trackHeight - (arrowSpace * 2));
  const thumbHeight = scrollState.isMobileLayout
    ? Math.min(128, availableTrackHeight)
    : Math.min(
      availableTrackHeight,
      Math.max(
        24,
        Math.round(availableTrackHeight * (scrollState.scrollArea.clientHeight / scrollState.scrollArea.scrollHeight))
      )
    );
  const travel = Math.max(0, availableTrackHeight - thumbHeight);
  const progress = Math.min(1, Math.max(0, scrollState.scrollArea.scrollTop / scrollState.maxScroll));

  thumb.style.top = `${arrowSpace}px`;
  thumb.style.height = `${thumbHeight}px`;
  thumb.style.transform = `translateY(${travel * progress}px)`;
}

export function wireAboutDialogScrollbar() {
  const dialog = dom.aboutDialog;
  const card = dialog?.querySelector('.about-dialog__card');
  const content = dialog?.querySelector(CONTENT_SELECTOR);
  const header = dialog?.querySelector(HEADER_SELECTOR);
  const track = dialog?.querySelector(TRACK_SELECTOR);
  const thumb = track?.querySelector(THUMB_SELECTOR);
  if (!dialog || !card || !content || !header || !track || !thumb) return;

  let frame = 0;
  let hideTimer = 0;
  const scheduleSync = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      syncScrollbar(dialog, card, content, header, track, thumb);
    });
  };

  const showWhileScrolling = () => {
    track.classList.add('u-visible');
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      track.classList.remove('u-visible');
    }, 700);
  };

  const scrollToPointer = (event) => {
    const scrollState = syncScrollArea(card, content);
    if (!scrollState.canScroll) return;

    const trackRect = track.getBoundingClientRect();
    const thumbHeight = thumb.getBoundingClientRect().height;
    const arrowSpace = Number.parseFloat(
      getComputedStyle(track).getPropertyValue('--about-dialog-scrollbar-arrow-space')
    ) || 0;
    const travel = Math.max(0, trackRect.height - (arrowSpace * 2) - thumbHeight);
    if (!travel) return;

    const progress = Math.min(1, Math.max(0, (event.clientY - trackRect.top - arrowSpace - (thumbHeight / 2)) / travel));
    scrollState.scrollArea.scrollTop = progress * scrollState.maxScroll;
  };

  const handlePointerDown = (event) => {
    if (event.target.closest?.(ARROW_SELECTOR)) return;
    if (window.matchMedia(MOBILE_LAYOUT_QUERY).matches || track.hidden) return;
    event.preventDefault();
    track.setPointerCapture(event.pointerId);
    scrollToPointer(event);
    showWhileScrolling();
  };

  const handlePointerMove = (event) => {
    if (track.hasPointerCapture(event.pointerId)) scrollToPointer(event);
  };

  const handlePointerEnd = (event) => {
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
  };

  const handleScroll = () => {
    showWhileScrolling();
    scheduleSync();
  };

  const handleArrowClick = (event) => {
    const arrow = event.target.closest?.(ARROW_SELECTOR);
    if (!arrow || track.hidden || window.matchMedia(MOBILE_LAYOUT_QUERY).matches) return;

    const scrollState = syncScrollArea(card, content);
    if (!scrollState.canScroll) return;

    const direction = arrow.classList.contains('about-dialog__scrollbar-arrow--up') ? -1 : 1;
    scrollState.scrollArea.scrollTop += direction * 40;
    showWhileScrolling();
  };

  card.addEventListener("scroll", handleScroll, { passive: true });
  content.addEventListener("scroll", handleScroll, { passive: true });
  track.addEventListener("pointerdown", handlePointerDown);
  track.addEventListener("pointermove", handlePointerMove);
  track.addEventListener("pointerup", handlePointerEnd);
  track.addEventListener("pointercancel", handlePointerEnd);
  track.addEventListener("click", handleArrowClick);
  window.addEventListener("resize", scheduleSync, { passive: true });
  dialog.addEventListener("close", () => {
    window.clearTimeout(hideTimer);
    track.classList.remove('u-visible');
    track.hidden = true;
    card.style.removeProperty('overflow-y');
    content.style.removeProperty('overflow-y');
    card.classList.remove('about-dialog__scroll-area--cannot-scroll');
    content.classList.remove('about-dialog__scroll-area--cannot-scroll');
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("#aboutButton")) scheduleSync();
  }, { passive: true });

  if (window.ResizeObserver) {
    const observer = new ResizeObserver(scheduleSync);
    [card, header, content, ...content.children].forEach((element) => observer.observe(element));
  }

  scheduleSync();
}
