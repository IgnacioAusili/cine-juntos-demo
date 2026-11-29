export function createReplyArrowIcon(targetDocument, className) {
  const icon = targetDocument.createElement("span");
  icon.className = className;
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = [
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'>",
    "<polyline points='9 17 4 12 9 7'/>",
    "<path d='M20 18v-2a4 4 0 0 0-4-4H4'/>",
    "</svg>",
  ].join("");
  return icon;
}
