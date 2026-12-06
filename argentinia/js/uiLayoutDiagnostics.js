// Passive, content-free UI diagnostics. Never changes DOM, engine state or priority.
export const UI_DIAGNOSTICS_VERSION = 1;
export const UI_DIAGNOSTICS_LIMITS = Object.freeze({ snapshots: 96, chars: 320000, settleMs: 1200, sampleMs: 3000 });
const TARGETS = Object.freeze({
  sidebar: '#sidebar-hud', section: '.log-section', log: '#game-log-box',
  priority: '#turn-priority-hud', priorityOwner: '#priority-owner-badge',
  phases: '#phase-indicator-container', actions: '.turn-controls',
  pass: '#btn-end-turn', filters: '#mp-log-filters', social: '#mp-social-shell'
});
const number = x => Number.isFinite(x) ? Math.round(x * 100) / 100 : null;
const cssKeys = ['display', 'visibility', 'overflowX', 'overflowY', 'minHeight', 'maxHeight',
  'gridTemplateRows', 'fontSize', 'lineHeight', 'zoom', 'transform'];

export function collectUiLayout(win = globalThis.window, doc = globalThis.document) {
  if (!win || !doc) return null;
  const mq = q => !!win.matchMedia?.(q).matches;
  const vv = win.visualViewport, screen = win.screen || {}, root = doc.documentElement;
  const nodes = {};
  for (const [key, selector] of Object.entries(TARGETS)) {
    const el = doc.querySelector(selector);
    if (!el) { nodes[key] = { present: false }; continue; }
    const r = el.getBoundingClientRect(), css = win.getComputedStyle(el);
    nodes[key] = {
      present: true, rendered: !!el.getClientRects().length && css.visibility !== 'hidden' && css.display !== 'none',
      rect: { x: number(r.x), y: number(r.y), width: number(r.width), height: number(r.height) },
      clientHeight: el.clientHeight, scrollHeight: el.scrollHeight, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth,
      hasContent: el.childElementCount > 0,
      css: Object.fromEntries(cssKeys.map(k => [k, String(css[k] || '').slice(0, 240)]))
    };
  }
  return {
    version: UI_DIAGNOSTICS_VERSION,
    window: { innerWidth: number(win.innerWidth), innerHeight: number(win.innerHeight),
      outerWidth: number(win.outerWidth), outerHeight: number(win.outerHeight), devicePixelRatio: number(win.devicePixelRatio) },
    screen: Object.fromEntries(['width', 'height', 'availWidth', 'availHeight', 'colorDepth'].map(k => [k, number(screen[k])])),
    visualViewport: vv ? Object.fromEntries(['width', 'height', 'scale', 'offsetLeft', 'offsetTop'].map(k => [k, number(vv[k])])) : null,
    zoom: { browserPercent: null, osScalePercent: null, reason: 'not_separately_exposed_by_browser',
      pinchScale: vv ? number(vv.scale) : null, pixelRatioIncludesDeviceScaleAndPageZoom: true },
    fullscreen: { api: !!doc.fullscreenElement, displayMode: mq('(display-mode: fullscreen)'),
      active: !!doc.fullscreenElement || mq('(display-mode: fullscreen)'),
      standalone: mq('(display-mode: standalone)') || !!win.navigator?.standalone },
    environment: { visibility: doc.visibilityState, focused: doc.hasFocus?.() ?? null,
      fonts: doc.fonts?.status || 'unsupported', orientation: screen.orientation?.type || null,
      coarsePointer: mq('(pointer: coarse)'), maxTouchPoints: win.navigator?.maxTouchPoints || 0,
      desktopBreakpoint: mq('(min-width: 769px)'),
      rootCssZoom: String(root ? win.getComputedStyle(root).zoom || '' : '').slice(0, 40),
      mobileMode: root?.classList.contains('argentinia-mobile') || false,
      mobileLogOpen: root?.classList.contains('arg-mobile-log-open') || false },
    nodes
  };
}

// Log contents may grow on every render: this must not generate geometry events.
export function uiLayoutFingerprint(snapshot) {
  if (!snapshot) return '';
  const { nodes, ...environment } = snapshot;
  return JSON.stringify({ ...environment, nodes: Object.fromEntries(Object.entries(nodes).map(([k, n]) => {
    const { scrollHeight, scrollWidth, hasContent, ...geometry } = n;
    return [k, geometry];
  })) });
}

export function findUiLayoutWarnings(snapshot) {
  if (!snapshot || snapshot.environment.visibility !== 'visible' || snapshot.environment.fonts === 'loading') return [];
  const n = snapshot.nodes, warnings = [];
  // Mobile has deliberately hidden/repositioned desktop HUD rows. Capture them, but
  // do not interpret that presentation (or a panned pinch viewport) as desktop clipping.
  if (snapshot.environment.mobileMode || (snapshot.visualViewport?.scale ?? 1) !== 1) return warnings;
  if (!n.sidebar?.rendered || !n.section?.rendered) return warnings;
  const add = (code, target) => warnings.push({ code, target });
  if (n.log?.rendered && n.log.hasContent && n.log.clientHeight < 24) add('UI_LOG_COLLAPSED', 'log');
  if (n.priority?.rendered && /hidden|clip/.test(n.priority.css.overflowY) && n.priority.scrollHeight > n.priority.clientHeight + 8)
    add('UI_PRIORITY_CLIPPED', 'priority');
  // Test a real child as well: a fixed-height parent can clip without overflowing itself.
  const owner = n.priorityOwner, priority = n.priority;
  if (owner?.rendered && priority?.rendered && /hidden|clip/.test(priority.css.overflowY) &&
      owner.rect.y + owner.rect.height > priority.rect.y + priority.rect.height + 4 && !warnings.some(w => w.target === 'priority'))
    add('UI_PRIORITY_CLIPPED', 'priority');
  const left = snapshot.visualViewport?.offsetLeft || 0, top = snapshot.visualViewport?.offsetTop || 0;
  const width = snapshot.visualViewport?.width ?? snapshot.window.innerWidth;
  const height = snapshot.visualViewport?.height ?? snapshot.window.innerHeight;
  const scrollableSection = /auto|scroll/.test(n.section.css.overflowY) && n.section.scrollHeight > n.section.clientHeight;
  for (const target of ['phases', 'pass']) {
    const node = n[target];
    if (!node?.rendered || node.rect.width <= 0) continue;
    const r = node.rect, section = n.section;
    if (r.height < 4 || r.x < left - 4 || r.x + r.width > left + width + 4 ||
        (!scrollableSection && (r.y < top - 4 || r.y + r.height > top + height + 4)) ||
        (/hidden|clip/.test(section.css.overflowY) && r.y + r.height > section.rect.y + section.rect.height + 4))
      add('UI_CONTROL_CLIPPED', target);
  }
  return warnings;
}

export function startUiLayoutDiagnostics({ onSnapshot, onFinding, onEvent, onContext, isGameplayReady,
  win = globalThis.window, doc = globalThis.document } = {}) {
  if (!win || !doc) return { capture() {}, request() {}, stop() {} };
  let stopped = false, timer = null, fingerprint = '', stableSince = 0, previousAt = 0, count = 0, chars = 0, capped = false;
  let measurementFailureReported = false;
  const pending = new Map(), active = new Map(), lastReported = new Map(), removers = [];
  let findings = 0;
  const observed = new Set();
  const observer = win.ResizeObserver ? new win.ResizeObserver(() => request('element_resize')) : null;
  function observeTargets() {
    for (const selector of Object.values(TARGETS)) {
      const el = doc.querySelector(selector);
      if (el && !observed.has(el)) { observed.add(el); observer?.observe(el); }
    }
  }
  function capture(reason = 'sample', force = false) {
    if (stopped) return null;
    try {
      observeTargets();
      const snapshot = collectUiLayout(win, doc), now = Date.now();
      if (!snapshot) return null;
      const next = uiLayoutFingerprint(snapshot), changed = next !== fingerprint;
      if (changed) { fingerprint = next; stableSince = now; pending.clear(); }
      const context = { version: UI_DIAGNOSTICS_VERSION, at: new Date(now).toISOString(), reason,
        window: snapshot.window, screen: snapshot.screen, visualViewport: snapshot.visualViewport,
        zoom: snapshot.zoom, fullscreen: snapshot.fullscreen, environment: snapshot.environment,
        snapshots: count, snapshotChars: chars, budgetReached: capped };
      function emitSnapshot() {
        const size = JSON.stringify(snapshot).length;
        if (count >= UI_DIAGNOSTICS_LIMITS.snapshots || chars + size > UI_DIAGNOSTICS_LIMITS.chars) {
          if (!capped) { capped = true; onEvent?.('ui_layout_budget_reached', { snapshots: count, snapshotChars: chars }); }
          return;
        }
        count++; chars += size; onSnapshot?.({ reason, capturedAt: context.at, snapshot });
      }
      if (changed || force) emitSnapshot();
      const ready = !!isGameplayReady?.() && snapshot.environment.visibility === 'visible' && snapshot.environment.fonts !== 'loading';
      function publishContext() {
        context.snapshots = count; context.snapshotChars = chars; context.budgetReached = capped;
        onContext?.(context);
      }
      if (!ready) { pending.clear(); stableSince = now; previousAt = now; publishContext(); return snapshot; }
      if (now - stableSince < UI_DIAGNOSTICS_LIMITS.settleMs) { previousAt = now; publishContext(); return snapshot; }
      const warnings = findUiLayoutWarnings(snapshot), keys = new Set(warnings.map(w => `${w.code}|${w.target}`));
      for (const [key, value] of active) if (!keys.has(key)) {
        onEvent?.('ui_layout_recovered', { code: value.code, target: value.target }); active.delete(key);
      }
      for (const key of pending.keys()) if (!keys.has(key)) pending.delete(key);
      for (const warning of warnings) {
        const key = `${warning.code}|${warning.target}`, since = pending.get(key);
        if (since == null) { pending.set(key, now); continue; }
        if (now - since < UI_DIAGNOSTICS_LIMITS.settleMs || now === previousAt) continue;
        if (active.has(key)) continue;
        active.set(key, warning);
        if (findings >= 48 || (lastReported.has(key) && now - lastReported.get(key) < 30000)) continue;
        findings++; lastReported.set(key, now);
        if (!changed && !force) emitSnapshot();
        onFinding?.({ code: warning.code, severity: 'warning',
          message: 'Posible recorte persistente del HUD; requiere revisión visual.',
          details: { target: warning.target, observation: 'layout_warning_not_confirmed_engine_bug',
            capturedAt: context.at, viewport: snapshot.window, measured: snapshot.nodes[warning.target] } });
      }
      previousAt = now;
      publishContext();
      return snapshot;
    } catch {
      // Diagnostics must never break gameplay or flood the existing error channel.
      if (!measurementFailureReported) { measurementFailureReported = true; onEvent?.('ui_layout_capture_unavailable', { reason: 'measurement_failed' }); }
      return null;
    }
  }
  function request(reason = 'render') {
    if (stopped || timer !== null) return;
    timer = win.setTimeout(() => { timer = null; capture(reason); }, 300);
  }
  function listen(target, event) {
    const handler = () => request(event);
    target?.addEventListener?.(event, handler, { passive: true });
    removers.push(() => target?.removeEventListener?.(event, handler));
  }
  for (const event of ['resize', 'orientationchange', 'focus', 'blur', 'pageshow']) listen(win, event);
  for (const event of ['fullscreenchange', 'visibilitychange']) listen(doc, event);
  for (const event of ['resize', 'scroll']) listen(win.visualViewport, event);
  listen(doc.fonts, 'loadingdone');
  const interval = win.setInterval(() => capture('periodic'), UI_DIAGNOSTICS_LIMITS.sampleMs);
  capture('session_start', true);
  return { capture, request, stop() {
    stopped = true; if (timer !== null) win.clearTimeout(timer); win.clearInterval(interval);
    observer?.disconnect(); observed.clear(); removers.forEach(remove => remove());
  } };
}
