export function focusDialogLabel(dialog) {
  const titleId = dialog?.getAttribute("aria-labelledby")?.trim().split(/\s+/)[0];
  const title = titleId ? document.getElementById(titleId) : null;
  if (!title || !dialog.contains(title)) return false;

  if (!title.hasAttribute("tabindex")) title.setAttribute("tabindex", "-1");
  title.focus({ preventScroll: true });
  return true;
}
