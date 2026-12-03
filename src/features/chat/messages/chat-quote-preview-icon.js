export function createQuotePreviewIcon(targetDocument, className) {
  const icon = targetDocument.createElement("span");
  icon.className = `${className} icon-mask icon-mask--quote`;
  icon.setAttribute("aria-hidden", "true");
  return icon;
}
