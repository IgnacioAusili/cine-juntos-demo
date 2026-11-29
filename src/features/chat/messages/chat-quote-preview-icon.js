const quoteMarkPath = [
  "M8.8 7.5 C5.7 8.9 4 11 4 13.8 v0.4",
  "c0 2 1.4 3.5 3.3 3.5 c1.8 0 3.2-1.3 3.2-3.1",
  "c0-1.7-1.2-3-2.8-3.2 c0.3-1.7 1.2-3.1 2.7-4.1 L8.8 7.5Z",
].join(" ");

export function createQuotePreviewIcon(targetDocument, className) {
  const icon = targetDocument.createElement("span");
  icon.className = className;
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = [
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='currentColor' focusable='false'>",
    `<path d='${quoteMarkPath}'/>`,
    `<path d='${quoteMarkPath}' transform='translate(9 0)'/>`,
    "</svg>",
  ].join("");
  return icon;
}
