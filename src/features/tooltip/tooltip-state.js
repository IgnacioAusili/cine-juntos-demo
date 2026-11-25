export const tooltipState = {
  tooltipFrame: 0,
  tooltipShowTimer: 0,
  tooltipShowContext: null,
  tooltipHideTimer: 0,
  suppressFocusTooltipUntil: null,
  suppressRestoredPointerover: false,
  suppressedMouseTooltipTargets: new WeakSet(),
  suppressedFocusTooltipTargets: new WeakSet(),
  touchTooltipPress: null,
  touchTooltipTimer: 0,
  suppressedTouchTooltipClickTargets: new Set(),
};
