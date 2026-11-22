export function getTooltipAnchorRect(anchor) {
  const anchorRect = anchor.getBoundingClientRect();
  const visiblePartSelector = anchor.classList?.contains("presence-pill")
    ? '.presence-pill__dot, .presence-pill__self-label, #participantCount, #overlayParticipantCount'
    : anchor.classList?.contains("player-rate-select")
      ? '.player-rate-select__label, .player-rate-select__chevron'
      : null;
  if (!visiblePartSelector) return anchorRect;

  const visibleParts = [...anchor.querySelectorAll(visiblePartSelector)]
    .map((part) => part.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0);
  if (!visibleParts.length) return anchorRect;

  const top = Math.min(...visibleParts.map((rect) => rect.top));
  const right = Math.max(...visibleParts.map((rect) => rect.right));
  const bottom = Math.max(...visibleParts.map((rect) => rect.bottom));
  const left = Math.min(...visibleParts.map((rect) => rect.left));
  return {
    top,
    right,
    bottom,
    left,
    width: right - left,
    height: bottom - top,
  };
}
