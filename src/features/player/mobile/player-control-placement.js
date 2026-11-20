import { dom } from "../../../core/dom.js";
import { syncPlayerControls } from "../controls/player-control-actions.js";

const MOBILE_PLAYER_CONTROLS_QUERY = "(max-width: 980px) and (hover: none) and (pointer: coarse)";

export function wireMobilePlayerControlPlacement() {
  const controls = [
    dom.playerBackButton,
    dom.playerPlayButton,
    dom.playerForwardButton,
  ].filter(Boolean);
  const centerActions = dom.playerCenterActions;
  const controlsBar = dom.playerBottomActions?.querySelector(".player-controls-bar");
  if (!controls.length || !centerActions || !controlsBar) return;

  const anchors = controls.map((control) => {
    const anchor = document.createComment(`player-${control.id}-origin`);
    controlsBar.insertBefore(anchor, control);
    return { control, anchor };
  });
  const mobileQuery = window.matchMedia(MOBILE_PLAYER_CONTROLS_QUERY);
  let isMobilePlacement = null;

  const syncPlacement = () => {
    const shouldCenter = mobileQuery.matches;
    if (shouldCenter === isMobilePlacement) return;
    isMobilePlacement = shouldCenter;

    if (shouldCenter) {
      anchors.forEach(({ control }) => centerActions.append(control));
    } else {
      anchors.forEach(({ control, anchor }) => {
        anchor.parentNode?.insertBefore(control, anchor.nextSibling);
      });
    }
    syncPlayerControls();
  };

  syncPlacement();
  centerActions.addEventListener("click", (event) => {
    const button = event.target?.closest?.("button");
    if (!button || !centerActions.contains(button) || button.disabled || button.getAttribute("aria-disabled") === "true") return;
    button.classList.remove('video-control-button--click-bouncing');
    void button.offsetWidth;
    button.classList.add('video-control-button--click-bouncing');
  });
  mobileQuery.addEventListener?.("change", syncPlacement);
  window.addEventListener("resize", syncPlacement, { passive: true });
}
