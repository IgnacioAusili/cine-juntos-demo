export function createReplyArrowIcon(targetDocument, className) {
  const icon = targetDocument.createElement("span");
  icon.className = `${className} icon-mask icon-mask--reply`;
  icon.setAttribute("aria-hidden", "true");
  return icon;
}
