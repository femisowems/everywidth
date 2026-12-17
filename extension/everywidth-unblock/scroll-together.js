/* Everywidth — Scroll together participant.
 *
 * Injected ONLY while Scroll together is on (optional "scripting"
 * permission, requested on the toggle click):
 *  - into the real tab (top frame) and the workspace preview frames
 *    via chrome.scripting.executeScript, and
 *  - into the side-panel preview frame via a dynamically registered
 *    content script scoped to that one origin (the side panel is not
 *    a tab, so executeScript cannot reach its frame; registration is
 *    removed when the mode turns off or the panel closes).
 *
 * On load this script asks the background worker whether an active
 * Scroll together session wants this frame (hello). Nested frames of
 * the previewed site, unrelated tabs and other origins are refused
 * and this script stays dormant. If accepted it holds a port open;
 * scrolling here (wheel, touch drag, keyboard, scrollbar — they all
 * end in a scroll event) reports the position as a RATIO of the
 * scrollable height, and the background relays it to the other
 * participants, which scroll to the same ratio. No page content is
 * read — only scrollY / scrollHeight / innerHeight.
 */
(function () {
  if (!/^https?:$/.test(location.protocol)) return;
  if (window.__ewScrollTogether) {
    /* Already installed in this document (e.g. re-injected after a
       toggle): re-hello so a fresh session can adopt this frame. */
    window.__ewScrollTogether.hello();
    return;
  }

  var state = {
    enabled: false,
    role: null,          /* "tab" (real tab) | "preview" (frame) */
    sessionId: null,
    port: null,
    appliedRatio: -1,    /* last ratio we were told to scroll to */
    appliedAt: 0,        /* when — the loop guard window */
    lastSentRatio: -1,
    rafPending: false,
    trailTimer: null
  };
  window.__ewScrollTogether = state;

  function maxScroll() {
    var doc = document.documentElement;
    var h = Math.max(doc ? doc.scrollHeight : 0,
                     document.body ? document.body.scrollHeight : 0);
    return Math.max(h - window.innerHeight, 0);
  }
  function ratio() {
    var max = maxScroll();
    if (max <= 0) return 0;
    var r = window.scrollY / max;
    return r < 0 ? 0 : r > 1 ? 1 : r;
  }
  function apply(r) {
    if (typeof r !== "number" || !isFinite(r)) return;
    r = r < 0 ? 0 : r > 1 ? 1 : r;
    state.appliedRatio = r;
    state.appliedAt = Date.now();
    var y = Math.round(r * maxScroll());
    try { window.scrollTo({ top: y, left: window.scrollX, behavior: "instant" }); }
    catch (e) { window.scrollTo(window.scrollX, y); }
  }

  function send() {
    state.rafPending = false;
    if (!state.enabled || !state.port) return;
    var r = ratio();
    /* Loop guard: a scroll event that merely echoes the position we
       were just told to apply is not user input — never relay it
       back. A genuine user scroll lands at a different ratio (or
       after the guard window) and passes straight through. */
    if (Date.now() - state.appliedAt < 350 &&
        Math.abs(r - state.appliedRatio) < 0.002) return;
    if (Math.abs(r - state.lastSentRatio) < 0.0004) return;
    state.lastSentRatio = r;
    try { state.port.postMessage({ type: "scroll", ratio: r }); } catch (e) {}
  }
  function queueSend() {
    if (!state.enabled) return;
    if (!state.rafPending) {
      state.rafPending = true;
      /* rAF-throttle: at most one report per frame while scrolling. */
      if (window.requestAnimationFrame) window.requestAnimationFrame(send);
      else setTimeout(send, 16);
    }
    /* Trailing debounce: always report the resting position, even
       if the last rAF report was coalesced away. */
    clearTimeout(state.trailTimer);
    state.trailTimer = setTimeout(send, 90);
  }
  window.addEventListener("scroll", queueSend, { passive: true });

  function disconnect() {
    state.enabled = false;
    state.role = null;
    state.sessionId = null;
    state.lastSentRatio = -1;
    if (state.port) {
      var p = state.port; state.port = null;
      try { p.disconnect(); } catch (e) {}
    }
  }

  state.hello = function () {
    if (state.enabled) return;
    var ancestor = "";
    try { ancestor = (location.ancestorOrigins && location.ancestorOrigins[0]) || ""; }
    catch (e) {}
    chrome.runtime.sendMessage({
      type: "ew-scroll-together-hello",
      isTop: window.top === window,
      ancestorOrigin: ancestor,
      origin: new URL(document.URL).origin
    }, function (res) {
      void chrome.runtime.lastError;
      if (!res || !res.enabled || state.enabled) return;
      state.enabled = true;
      state.role = res.role;
      state.sessionId = res.sessionId;
      state.lastSentRatio = -1;
      var port = chrome.runtime.connect({ name: "ew-scroll-together" });
      state.port = port;
      port.onMessage.addListener(function (msg) {
        if (!msg) return;
        if (msg.type === "apply") apply(msg.ratio);
        else if (msg.type === "disable") disconnect();
      });
      port.onDisconnect.addListener(function () {
        if (state.port === port) disconnect();
      });
      try {
        port.postMessage({ type: "hello", sessionId: res.sessionId,
                           role: res.role, ratio: ratio() });
      } catch (e) {}
      /* Align a joining preview to the real tab's position. */
      if (res.role === "preview" && typeof res.alignRatio === "number")
        apply(res.alignRatio);
    });
  };
  state.hello();
})();
