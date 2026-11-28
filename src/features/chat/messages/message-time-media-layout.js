export function prepareMediaTextFlow(bubble, content, text, timeAnchor) {
  bubble.classList.add('message__bubble--media-text');
  content.classList.add('message__content--media-text');

  const previousTimeRow = text.closest('.message__text-time-row');
  if (previousTimeRow?.parentElement === content) {
    previousTimeRow.before(timeAnchor, text);
    previousTimeRow.remove();
  }

  const media = [...content.children].find((child) =>
    child.matches('.message__media-strip-shell, .message__media-link'),
  );
  if (media) content.prepend(media);
  content.insertBefore(timeAnchor, text);
}

export function applyStandaloneTextTimeLayout(content, text, timeAnchor, gap) {
  content.insertBefore(text, timeAnchor);
  timeAnchor.style.float = 'none';
  timeAnchor.style.display = 'flex';
  timeAnchor.style.width = '100%';
  timeAnchor.style.height = 'auto';
  timeAnchor.style.marginLeft = '0';
  timeAnchor.style.marginTop = `${gap}px`;
  timeAnchor.style.shapeOutside = 'none';
  timeAnchor.style.justifyContent = 'flex-end';
  timeAnchor.style.alignItems = 'flex-start';
  timeAnchor.querySelector('.message__time')?.style.removeProperty('transform');
}
