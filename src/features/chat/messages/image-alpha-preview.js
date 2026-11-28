const MAX_SCAN_EDGE = 1024;
const trimEntries = new WeakMap();
const resizeObservers = new WeakMap();

export function prepareAlphaTrimPreview(image, link) {
  let handled = false;
  const prepare = () => {
    if (handled || !image.naturalWidth || !image.naturalHeight) return;
    handled = true;
    const bounds = getVisibleBounds(image);
    if (!bounds) return;
    if (bounds.empty) {
      link.hidden = true;
      return;
    }

    const linkStyle = getComputedStyle(link);
    const maxWidth = parsePixels(linkStyle.maxWidth);
    const flexBasis = parsePixels(linkStyle.flexBasis);
    const basis = flexBasis > 0 ? flexBasis : maxWidth > 0 ? maxWidth : 260;
    const strip = link.parentElement;
    const preferredMediaTextWidth = link.closest(".message__bubble--media-text")
      ? parsePixels(getComputedStyle(strip).getPropertyValue("--message-media-min-item-width"))
      : 0;
    const maxHeight = parsePixels(getComputedStyle(image).maxHeight);
    const root = link.closest(".chat-message-list") || link.parentElement;
    const entry = {
      image,
      link,
      bounds,
      root,
      basis: preferredMediaTextWidth > 0
        ? Math.min(basis, preferredMediaTextWidth)
        : basis > 0 ? basis : Infinity,
      maxWidth: maxWidth > 0 ? maxWidth : Infinity,
      maxHeight: maxHeight > 0 ? maxHeight : Infinity,
    };

    link.classList.add("message__media-link--alpha-trim");
    trimEntries.set(link, entry);
    updateTrimLayout(entry);
    observeRoot(root);
  };

  const prepareAfterRender = () => requestAnimationFrame(prepare);
  image.addEventListener("load", prepareAfterRender, { once: true });
  if (image.complete) prepareAfterRender();
}

function getVisibleBounds(image) {
  const source = image.currentSrc || image.src;
  if (!isReadableImageSource(source)) return null;
  if (/^data:image\/gif[;,]/i.test(source)) {
    return { left: 0, top: 0, width: image.naturalWidth, height: image.naturalHeight };
  }

  const scale = Math.min(1, MAX_SCAN_EDGE / image.naturalWidth, MAX_SCAN_EDGE / image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  try {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    let hasTransparency = false;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const alpha = pixels[(y * width + x) * 4 + 3];
        if (alpha < 255) hasTransparency = true;
        if (alpha === 0) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }

    if (right < left) return { empty: true };
    if (!hasTransparency) return null;

    return {
      left: Math.floor(left / scale),
      top: Math.floor(top / scale),
      width: Math.min(image.naturalWidth, Math.ceil((right + 1) / scale)) - Math.floor(left / scale),
      height: Math.min(image.naturalHeight, Math.ceil((bottom + 1) / scale)) - Math.floor(top / scale),
    };
  } catch {
    return null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function isReadableImageSource(source) {
  try {
    const url = new URL(source, document.baseURI);
    return url.protocol === "data:" || url.protocol === "blob:" || url.origin === location.origin;
  } catch {
    return false;
  }
}

function updateTrimLayout(entry) {
  const { image, link, bounds, root } = entry;
  const strip = link.parentElement;
  const siblings = strip?.querySelectorAll(":scope > .message__media-link:not([hidden])").length || 1;
  const gap = parsePixels(getComputedStyle(strip || link).columnGap);
  const stripWidth = strip?.clientWidth || root?.clientWidth || entry.basis;
  const availableWidth = Math.max(
    1,
    (stripWidth - gap * (siblings - 1)) / siblings,
  );
  const maxWidth = Math.min(entry.basis, entry.maxWidth, availableWidth);
  const scale = Math.min(maxWidth / bounds.width, entry.maxHeight / bounds.height);
  if (!Number.isFinite(scale) || scale <= 0) return;

  link.style.flex = `0 0 ${bounds.width * scale}px`;
  link.style.width = `${bounds.width * scale}px`;
  link.style.height = `${bounds.height * scale}px`;
  link.style.minWidth = "0";
  link.style.maxWidth = `${bounds.width * scale}px`;

  image.style.left = `${-bounds.left * scale}px`;
  image.style.top = `${-bounds.top * scale}px`;
  image.style.width = `${image.naturalWidth * scale}px`;
  image.style.height = `${image.naturalHeight * scale}px`;
  image.style.maxWidth = "none";
  image.style.maxHeight = "none";
  image.style.objectFit = "fill";
  image.style.background = "transparent";
}

function observeRoot(root) {
  if (!root || resizeObservers.has(root) || typeof ResizeObserver !== "function") return;
  const observer = new ResizeObserver(() => {
    root.querySelectorAll(".message__media-link--alpha-trim").forEach((link) => {
      const entry = trimEntries.get(link);
      if (entry) updateTrimLayout(entry);
    });
  });
  observer.observe(root);
  resizeObservers.set(root, observer);
}

function parsePixels(value) {
  const match = /^([\d.]+)px$/.exec(String(value || "").trim());
  return match ? Number(match[1]) : 0;
}
