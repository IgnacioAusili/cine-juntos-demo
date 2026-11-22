const DIAGNOSTIC_TAG = '[LOBBY-TICKET-TRACE]';
const TICKET_STYLE_PROPERTIES = [
  '--lobby-ticket-adaptive-scale',
  '--lobby-ticket-adaptive-track-size',
  '--lobby-ticket-fit-height',
  '--lobby-ticket-fit-offset-y',
  '--lobby-ticket-fit-padding-top',
  '--lobby-ticket-fit-padding-bottom',
  '--lobby-ticket-fit-body-gap',
  '--lobby-ticket-fit-head-padding',
  '--lobby-ticket-fit-fields-gap',
  '--lobby-ticket-fit-control-height',
  '--lobby-ticket-fit-action-height',
];

function roundPixels(value) {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

function getRect(element) {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return {
    x: roundPixels(rect.x),
    y: roundPixels(rect.y),
    width: roundPixels(rect.width),
    height: roundPixels(rect.height),
    top: roundPixels(rect.top),
    right: roundPixels(rect.right),
    bottom: roundPixels(rect.bottom),
    left: roundPixels(rect.left),
  };
}

function getComputedValues(element, properties) {
  if (!element) return null;
  const style = getComputedStyle(element);
  return Object.fromEntries(properties.map((property) => [
    property,
    style.getPropertyValue(property).trim() || null,
  ]));
}

function getButtonSnapshot(button) {
  if (!button) return null;
  const label = button.querySelector('.button__label');
  const spinner = button.querySelector('.button__spinner');
  const style = getComputedStyle(button);
  return {
    id: button.id,
    text: button.textContent.trim(),
    rect: getRect(button),
    disabled: button.disabled,
    loading: button.dataset.loading || 'false',
    ariaBusy: button.getAttribute('aria-busy'),
    width: style.width,
    height: style.height,
    labelOpacity: label ? getComputedStyle(label).opacity : null,
    spinnerDisplay: spinner ? getComputedStyle(spinner).display : null,
  };
}

function getTicketSnapshot(screen, ticket, trigger, detail) {
  const root = document.documentElement;
  const body = document.body;
  const viewport = window.visualViewport;
  const scrollingElement = document.scrollingElement;
  const grid = screen.querySelector('.lobby-screen__grid');
  const footer = screen.querySelector('.lobby-screen__footer');
  const marquee = screen.querySelector('.lobby-screen__marquee');
  const ticketBody = ticket.querySelector('.lobby-screen__ticket-body');
  const head = ticket.querySelector('.lobby-screen__ticket-head');
  const fields = ticket.querySelector('.lobby-screen__fields');
  const dialog = document.querySelector('#firebaseAccessDialog');
  const ticketStyle = getComputedStyle(ticket);
  const gridStyle = grid ? getComputedStyle(grid) : null;
  const activeElement = document.activeElement;
  const describeElement = (element) => element
    ? `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}`
    : null;
  const getChildren = (selector) => [...ticket.querySelectorAll(selector)].map((element) => ({
    tag: describeElement(element),
    rect: getRect(element),
  }));

  return {
    timestamp: new Date().toISOString(),
    elapsedMs: roundPixels(performance.now()),
    trigger,
    detail,
    viewport: {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      visualWidth: roundPixels(viewport?.width),
      visualHeight: roundPixels(viewport?.height),
      visualScale: roundPixels(viewport?.scale),
      devicePixelRatio: window.devicePixelRatio,
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
    },
    page: {
      bodyClass: body.className,
      layout: body.dataset.lobbyLayout || null,
      flow: body.dataset.lobbyFlow || null,
      orientation: body.dataset.lobbyViewportOrientation || null,
      keyboardOpen: body.dataset.lobbyKeyboardOpen || 'false',
      browserKeyboardOpen: body.dataset.lobbyBrowserKeyboardOpen || 'false',
      activeElement: describeElement(activeElement),
      scrollX: roundPixels(window.scrollX),
      scrollY: roundPixels(window.scrollY),
      documentClientWidth: root.clientWidth,
      documentClientHeight: root.clientHeight,
      documentScrollWidth: root.scrollWidth,
      documentScrollHeight: root.scrollHeight,
      bodyOverflow: getComputedStyle(body).overflow,
      bodyScrollbarGutter: getComputedStyle(body).scrollbarGutter,
    },
    ticket: {
      visible: ticket.getClientRects().length > 0,
      rect: getRect(ticket),
      offsetWidth: ticket.offsetWidth,
      offsetHeight: ticket.offsetHeight,
      clientWidth: ticket.clientWidth,
      clientHeight: ticket.clientHeight,
      css: {
        display: ticketStyle.display,
        position: ticketStyle.position,
        width: ticketStyle.width,
        height: ticketStyle.height,
        minHeight: ticketStyle.minHeight,
        top: ticketStyle.top,
        transform: ticketStyle.transform,
        translate: ticketStyle.translate,
        transition: ticketStyle.transition,
      transitionProperty: ticketStyle.transitionProperty,
      transitionDuration: ticketStyle.transitionDuration,
      transitionDelay: ticketStyle.transitionDelay,
      transitionTimingFunction: ticketStyle.transitionTimingFunction,
      },
      dataset: {
        fit: ticket.dataset.lobbyTicketFit || 'false',
        compressed: ticket.dataset.lobbyTicketFitCompressed || 'false',
      },
      customProperties: getComputedValues(ticket, TICKET_STYLE_PROPERTIES),
      inlineStyle: ticket.getAttribute('style'),
    },
    ticketContents: {
      body: getRect(ticketBody),
      head: getRect(head),
      fields: getRect(fields),
      inputs: getChildren('.lobby-screen__fields input'),
      actions: getChildren('.lobby-screen__actions > .button'),
    },
    grid: {
      rect: getRect(grid),
      columns: gridStyle?.gridTemplateColumns || null,
      rows: gridStyle?.gridTemplateRows || null,
      columnGap: gridStyle?.columnGap || null,
      rowGap: gridStyle?.rowGap || null,
      adaptiveTrackSize: gridStyle?.getPropertyValue('--lobby-ticket-adaptive-track-size').trim() || null,
      adaptiveScale: gridStyle?.getPropertyValue('--lobby-ticket-adaptive-scale').trim() || null,
    },
    lobby: {
      rect: getRect(screen),
      marquee: getRect(marquee),
      footer: getRect(footer),
    },
    buttons: {
      create: getButtonSnapshot(document.querySelector('#createRoomButton')),
      join: getButtonSnapshot(document.querySelector('#joinRoomButton')),
      offline: getButtonSnapshot(document.querySelector('#firebaseAccessLocal')),
      shared: getButtonSnapshot(document.querySelector('#firebaseAccessSubmit')),
    },
    dialog: {
      open: Boolean(dialog?.open),
      rect: getRect(dialog),
    },
  };
}

export function wireLobbyTicketDiagnostics(screen) {
  const ticket = screen?.querySelector('.lobby-screen__ticket');
  if (!screen || !ticket) return;

  let previousSignature = '';
  let previousState = null;
  let lastLoggedAt = 0;
  let deferredLogTimer = 0;
  let deferredTrigger = '';
  let deferredDetail = '';
  let pendingFrame = 0;
  let transitionSamplingUntil = 0;
  let transitionFrame = 0;

  const logSnapshot = (trigger, detail = '', force = false) => {
    const now = performance.now();
    const minimumLogInterval = 80;
    if (!force && lastLoggedAt && now - lastLoggedAt < minimumLogInterval) {
      deferredTrigger = trigger;
      deferredDetail = detail;
      if (!deferredLogTimer) {
        deferredLogTimer = window.setTimeout(() => {
          deferredLogTimer = 0;
          logSnapshot(deferredTrigger, deferredDetail);
        }, minimumLogInterval - (now - lastLoggedAt));
      }
      return;
    }

    const snapshot = getTicketSnapshot(screen, ticket, trigger, detail);
    const { timestamp, elapsedMs, trigger: snapshotTrigger, detail: snapshotDetail, ...state } = snapshot;
    const signature = JSON.stringify(state);
    if (!force && signature === previousSignature) return;
    const getRectDelta = (current, previous) => current && previous
      ? Object.fromEntries(['x', 'y', 'width', 'height'].map((key) => [
        key,
        roundPixels(current[key] - previous[key]),
      ]))
      : null;
    const delta = previousState ? {
      viewport: {
        width: state.viewport.innerWidth - previousState.viewport.innerWidth,
        height: state.viewport.innerHeight - previousState.viewport.innerHeight,
        visualWidth: roundPixels(state.viewport.visualWidth - previousState.viewport.visualWidth),
        visualHeight: roundPixels(state.viewport.visualHeight - previousState.viewport.visualHeight),
      },
      ticket: getRectDelta(state.ticket.rect, previousState.ticket.rect),
      grid: getRectDelta(state.grid.rect, previousState.grid.rect),
      scrollY: roundPixels(state.page.scrollY - previousState.page.scrollY),
    } : null;
    previousSignature = signature;
    previousState = state;
    lastLoggedAt = now;
    console.info(DIAGNOSTIC_TAG, JSON.stringify({
      timestamp,
      elapsedMs,
      trigger: snapshotTrigger,
      detail: snapshotDetail,
      delta,
      ...state,
    }));
  };

  const scheduleSnapshot = (trigger, detail = '', force = false) => {
    if (pendingFrame) cancelAnimationFrame(pendingFrame);
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = 0;
      logSnapshot(trigger, detail, force);
    });
  };

  const sampleTransitionFrames = () => {
    transitionFrame = 0;
    if (document.hidden || !document.body.classList.contains('page-context--lobby')) return;
    logSnapshot('transition-frame');
    if (performance.now() < transitionSamplingUntil) {
      transitionFrame = requestAnimationFrame(sampleTransitionFrames);
    }
  };

  const startTransitionSampling = () => {
    transitionSamplingUntil = Math.max(transitionSamplingUntil, performance.now() + 1500);
    if (!transitionFrame) transitionFrame = requestAnimationFrame(sampleTransitionFrames);
  };

  const mutationObserver = new MutationObserver((records) => {
    const details = records.map(({ target, attributeName }) => {
      const name = target.id || target.classList?.item(0) || target.tagName.toLowerCase();
      return `${name}.${attributeName}`;
    });
    scheduleSnapshot('mutation', [...new Set(details)].join(','));
  });
  const observeAttributes = (element, attributes) => {
    if (!element) return;
    mutationObserver.observe(element, { attributes: true, attributeFilter: attributes });
  };

  observeAttributes(document.body, [
    'class',
    'data-lobby-layout',
    'data-lobby-flow',
    'data-lobby-viewport-orientation',
    'data-lobby-keyboard-open',
    'data-lobby-browser-keyboard-open',
  ]);
  observeAttributes(screen, ['class', 'data-lobby-marquee']);
  observeAttributes(ticket, ['class', 'style', 'data-lobby-ticket-fit', 'data-lobby-ticket-fit-compressed']);
  observeAttributes(screen.querySelector('.lobby-screen__grid'), ['class', 'style']);
  observeAttributes(screen.querySelector('.lobby-screen__footer'), ['class', 'style']);
  observeAttributes(document.querySelector('#firebaseAccessDialog'), ['class', 'style', 'open']);
  [
    '#createRoomButton',
    '#joinRoomButton',
    '#firebaseAccessLocal',
    '#firebaseAccessSubmit',
  ].forEach((selector) => {
    observeAttributes(document.querySelector(selector), ['class', 'style', 'disabled', 'data-loading', 'aria-busy']);
  });

  if ('ResizeObserver' in window) {
    const resizeObserver = new ResizeObserver((entries) => {
      const names = entries.map(({ target }) => target.id || target.classList?.item(0) || target.tagName.toLowerCase());
      scheduleSnapshot('resize-observer', [...new Set(names)].join(','));
    });
    [
      screen,
      screen.querySelector('.lobby-screen__grid'),
      screen.querySelector('.lobby-screen__hero'),
      screen.querySelector('.lobby-screen__marquee'),
      screen.querySelector('.lobby-screen__footer'),
      ticket,
      ticket.querySelector('.lobby-screen__ticket-body'),
      ticket.querySelector('.lobby-screen__ticket-head'),
      ticket.querySelector('.lobby-screen__fields'),
      ...ticket.querySelectorAll('.lobby-screen__fields input, .lobby-screen__actions > .button'),
    ].filter(Boolean).forEach((element) => resizeObserver.observe(element));
  }

  const relevantClickTargets = [
    '#createRoomButton',
    '#joinRoomButton',
    '#firebaseAccessLocal',
    '#firebaseAccessSubmit',
    '#firebaseAccessClose',
  ].join(',');
  document.addEventListener('click', (event) => {
    const target = event.target.closest?.(relevantClickTargets);
    if (target) scheduleSnapshot('click', target.id, true);
  }, true);

  ['focusin', 'focusout'].forEach((eventName) => {
    screen.addEventListener(eventName, (event) => {
      scheduleSnapshot(eventName, event.target.id || event.target.tagName.toLowerCase());
    }, true);
  });

  ['resize', 'orientationchange'].forEach((eventName) => {
    window.addEventListener(eventName, () => scheduleSnapshot(`window:${eventName}`));
  });
  window.visualViewport?.addEventListener('resize', () => scheduleSnapshot('visual-viewport:resize'));
  window.visualViewport?.addEventListener('scroll', () => scheduleSnapshot('visual-viewport:scroll'));

  screen.addEventListener('transitionrun', (event) => {
    if (!ticket.contains(event.target)) return;
    scheduleSnapshot('transitionrun', `${event.propertyName}:${event.target.className || event.target.tagName}`, true);
    startTransitionSampling();
  }, true);
  screen.addEventListener('transitionend', (event) => {
    if (ticket.contains(event.target)) {
      scheduleSnapshot('transitionend', `${event.propertyName}:${event.target.className || event.target.tagName}`, true);
    }
  }, true);
  document.querySelector('#firebaseAccessDialog')?.addEventListener('close', () => {
    scheduleSnapshot('dialog:close', '#firebaseAccessDialog', true);
  });

  window.__logLobbyTicket = (reason = 'manual') => logSnapshot(reason, '', true);
  logSnapshot('initial', '', true);
}
