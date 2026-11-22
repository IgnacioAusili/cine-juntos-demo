import { dom } from "../../core/dom.js";
import { scheduleLobbyContentCenter } from "./lobby-content-layout.js";
import { wireLobbyTicketDiagnostics } from "./lobby-ticket-diagnostics.js";
import { wireLobbyMarqueeContent } from "./lobby-marquee.js";

const STORAGE_KEY = "cine-juntos-lobby-layout-variant";
const DEFAULT_VARIANT = "columns";

const VARIANT_VALUES = new Set(["stacked", "columns", "hero", "compact"]);

function getSavedVariant() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return VARIANT_VALUES.has(value) ? value : DEFAULT_VARIANT;
  } catch {
    return DEFAULT_VARIANT;
  }
}

function saveVariant(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // El selector sigue funcionando aunque el navegador bloquee storage.
  }
}

function applyVariant(select, value) {
  const nextValue = VARIANT_VALUES.has(value) ? value : DEFAULT_VARIANT;
  document.body.dataset.lobbyLayout = nextValue;
  if (select) select.value = nextValue;
}

function syncLobbyViewportOrientation(force = false) {
  const body = document.body;
  if (
    !force
    && (
      body.dataset.lobbyInputFocused === "true"
      || body.dataset.lobbyKeyboardOpen === "true"
    )
  ) return;

  body.dataset.lobbyViewportOrientation = window.matchMedia("(orientation: landscape)").matches
    ? "landscape"
    : "portrait";
}

export function wireLobbyLayoutVariants() {
  const select = document.querySelector("#lobbyLayoutVariant");
  applyVariant(select, getSavedVariant());
  syncLobbyViewportOrientation();

  const screen = dom.lobbyScreen;
  if (screen) {
    wireLobbyTicketDiagnostics(screen);
    wireLobbyMarqueeContent(screen);
    window.addEventListener("resize", () => {
      syncLobbyViewportOrientation();
      scheduleLobbyContentCenter();
    }, { passive: true });
    const handleOrientationChange = () => {
      syncLobbyViewportOrientation(true);
      scheduleLobbyContentCenter();
    };
    window.addEventListener("orientationchange", handleOrientationChange, { passive: true });
    window.screen.orientation?.addEventListener?.("change", handleOrientationChange);

    if (typeof MutationObserver === "function") {
      let wasLobbyVisible = document.body.classList.contains('page-context--lobby');
      const visibilityObserver = new MutationObserver(() => {
        const isLobbyVisible = document.body.classList.contains('page-context--lobby');
        if (isLobbyVisible && !wasLobbyVisible) scheduleLobbyContentCenter();
        wasLobbyVisible = isLobbyVisible;
      });
      visibilityObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }

    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(scheduleLobbyContentCenter);
      // Observar solo referencias externas al ajuste. El grid, el hero, el
      // título y el boleto cambian de tamaño dentro de syncLobbyContentCenter;
      // observarlos vuelve a disparar el mismo cálculo mientras se redimensiona.
      [...screen.querySelectorAll('.lobby-screen__marquee, .lobby-screen__footer')]
        .forEach((element) => observer.observe(element));
    }
  }

  scheduleLobbyContentCenter();
  if (document.fonts?.ready) document.fonts.ready.then(scheduleLobbyContentCenter);

  if (!select) return;

  select.addEventListener("change", () => {
    applyVariant(select, select.value);
    saveVariant(select.value);
    scheduleLobbyContentCenter();
  });
}
