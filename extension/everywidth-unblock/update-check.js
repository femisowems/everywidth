/* Everywidth update checker (v0.3.12) — manual install, never
   auto-install.
 *
 * Why: an unpacked ("Load unpacked") install cannot update itself,
 * and until now nothing told its owner a newer release existed
 * (v0.3.9 installs silently lost capture-editor edits on close).
 *
 * How: the background worker owns the check. A chrome.alarms daily
 * alarm plus a throttled check on install/startup ask GitHub for the
 * latest release of femisowems/everywidth at most once a day; the
 * popup, options and capture pages have a manual "Check for updates"
 * button that messages the worker. A newer stable release shows a
 * "!" toolbar badge and a banner (popup + capture page) with the
 * version, direct release + zip links, Dismiss (that version) and
 * Remind me later (7-day snooze, per version). Updating stays
 * manual: download the zip, replace the permanent folder's contents,
 * reload at chrome://extensions — the banner spells that out and
 * never claims auto-install.
 *
 * Privacy: the ONLY request is a GET to
 * api.github.com/repos/femisowems/everywidth/releases/latest —
 * credentials omitted, no referrer, no identifiers, no tab URL, no
 * page content, no analytics. ETag + last-check are cached in
 * chrome.storage.local so repeat checks are conditional (304s).
 * 403/429 backs off (Retry-After / rate-limit reset honoured);
 * offline automatic checks are silent and still throttle to daily,
 * so there is no retry storm. Settings can turn automatic checks
 * off (updateCheckDaily); a manual tap still checks once, because
 * that tap is the consent.
 *
 * Loaded by background.js (importScripts), popup/options/capture
 * (script tag) and Node tests (module.exports). The checker core
 * takes fetch/storage/clock as injected deps so tests mock all
 * three, plus alarms at the background layer.
 */
(function (root) {
  "use strict";

  var RELEASES_URL = "https://github.com/femisowems/everywidth/releases";
  var LATEST_API =
    "https://api.github.com/repos/femisowems/everywidth/releases/latest";
  var ALARM_NAME = "ew-update-check";
  var CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000; /* daily */
  var REMIND_MS = 7 * 24 * 60 * 60 * 1000; /* snooze 7 days */
  var MIN_BACKOFF_MS = 15 * 60 * 1000;
  var DEFAULT_BACKOFF_MS = 60 * 60 * 1000;
  var MAX_BACKOFF_MS = 24 * 60 * 60 * 1000;
  var STORAGE_KEY = "ewUpdateCheck";

  /* ---- semver (prerelease-aware; build metadata ignored) ---- */
  function parseVersion(raw) {
    var s = String(raw || "").trim().replace(/^v/i, "");
    var m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
      .exec(s);
    if (!m) return null;
    return {
      major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]),
      prerelease: m[4] ? m[4].split(".") : null,
      version: m[1] + "." + m[2] + "." + m[3] + (m[4] ? "-" + m[4] : "")
    };
  }
  function compareVersions(a, b) {
    var pa = parseVersion(a), pb = parseVersion(b);
    if (!pa && !pb) return 0;
    if (!pa) return -1; /* unparseable sorts below any real release */
    if (!pb) return 1;
    if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
    if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
    if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;
    if (!pa.prerelease && !pb.prerelease) return 0;
    if (!pa.prerelease) return 1; /* release > prerelease */
    if (!pb.prerelease) return -1;
    var len = Math.max(pa.prerelease.length, pb.prerelease.length);
    for (var i = 0; i < len; i++) {
      var xa = pa.prerelease[i], xb = pb.prerelease[i];
      if (xa === undefined) return -1;
      if (xb === undefined) return 1;
      var na = /^\d+$/.test(xa), nb = /^\d+$/.test(xb);
      if (na && nb) {
        if (Number(xa) !== Number(xb)) return Number(xa) < Number(xb) ? -1 : 1;
      } else if (na !== nb) {
        return na ? -1 : 1; /* numeric ids sort below alphanumeric */
      } else if (xa !== xb) {
        return xa < xb ? -1 : 1;
      }
    }
    return 0;
  }

  /* ---- release payload ---- */
  function safeReleaseUrl(url) {
    var s = String(url || "");
    return /^https:\/\/github\.com\/femisowems\/everywidth\/releases(\/|$)/.test(s)
      ? s : "";
  }
  function safeZipUrl(url) {
    var s = String(url || "");
    return /^https:\/\/github\.com\/femisowems\/everywidth\/releases\/download\//.test(s)
      ? s : "";
  }
  /* GitHub latest-release JSON -> {version, releaseUrl, zipUrl,
     publishedAt} or null. Drafts/prereleases never notify (the
     /latest endpoint already excludes them; belt and braces). URLs
     are pinned to this repo so a mangled payload cannot point the
     banner's download button somewhere else. */
  function parseLatestRelease(json) {
    if (!json || typeof json !== "object" || json.draft || json.prerelease)
      return null;
    var parsed = parseVersion(json.tag_name);
    if (!parsed || parsed.prerelease) return null;
    var assets = Array.isArray(json.assets) ? json.assets : [];
    var zipUrl = "";
    assets.forEach(function (asset) {
      if (!asset || !/\.zip$/i.test(String(asset.name || ""))) return;
      var url = safeZipUrl(asset.browser_download_url);
      if (!url) return;
      if (asset.name === "everywidth-unblock.zip") zipUrl = url;
      else if (!zipUrl) zipUrl = url;
    });
    return {
      version: parsed.version,
      releaseUrl: safeReleaseUrl(json.html_url) ||
        RELEASES_URL + "/tag/v" + parsed.version,
      zipUrl: zipUrl,
      publishedAt: String(json.published_at || "").slice(0, 40)
    };
  }

  /* ---- cached state (chrome.storage.local, this machine only) ---- */
  function emptyState() {
    return {
      checkedAt: 0,      /* last successful (200/304) check */
      attemptedAt: 0,    /* last attempt of any kind (throttle key) */
      etag: "",
      latestVersion: "",
      latestUrl: "",     /* release page */
      zipUrl: "",
      publishedAt: "",
      dismissedVersion: "",
      remindVersion: "",
      remindAfter: 0,
      backoffUntil: 0
    };
  }
  function sanitizeState(raw) {
    var s = emptyState();
    if (!raw || typeof raw !== "object") return s;
    ["checkedAt", "attemptedAt", "remindAfter", "backoffUntil"]
      .forEach(function (k) {
        var n = Number(raw[k]);
        s[k] = Number.isFinite(n) && n > 0 ? n : 0;
      });
    if (typeof raw.etag === "string") s.etag = raw.etag.slice(0, 200);
    var latest = parseVersion(raw.latestVersion);
    if (latest) s.latestVersion = latest.version;
    s.latestUrl = safeReleaseUrl(raw.latestUrl);
    s.zipUrl = safeZipUrl(raw.zipUrl);
    s.publishedAt = String(raw.publishedAt || "").slice(0, 40);
    var dismissed = parseVersion(raw.dismissedVersion);
    if (dismissed) s.dismissedVersion = dismissed.version;
    var remind = parseVersion(raw.remindVersion);
    if (remind) s.remindVersion = remind.version;
    return s;
  }
  /* Banner/badge only for a genuinely newer release the user has not
     dismissed (that version) or snoozed (7 days, that version). A
     still-newer release always re-shows. */
  function shouldShow(state, currentVersion, now) {
    var s = sanitizeState(state);
    if (!s.latestVersion) return false;
    if (compareVersions(s.latestVersion, currentVersion) <= 0) return false;
    if (s.dismissedVersion === s.latestVersion) return false;
    if (s.remindVersion === s.latestVersion && now < s.remindAfter)
      return false;
    return true;
  }
  function isCheckDue(state, now) {
    var s = sanitizeState(state);
    return !s.attemptedAt || now - s.attemptedAt >= CHECK_INTERVAL_MS;
  }

  function headerValue(headers, name) {
    if (!headers) return "";
    if (typeof headers.get === "function") {
      try { return headers.get(name) || ""; } catch { return ""; }
    }
    var lower = name.toLowerCase();
    for (var k in headers)
      if (k.toLowerCase() === lower) return String(headers[k] || "");
    return "";
  }
  /* 403/429 backoff: honour Retry-After / X-RateLimit-Reset, clamped
     to [15min, 24h] so a skewed clock or hostile header can neither
     cause a retry storm nor mute checks forever. */
  function backoffUntil(headers, now) {
    var until = 0;
    var retryAfter = String(headerValue(headers, "retry-after")).trim();
    if (/^\d+$/.test(retryAfter)) until = now + Number(retryAfter) * 1000;
    else if (retryAfter) {
      var parsed = Date.parse(retryAfter);
      if (Number.isFinite(parsed)) until = parsed;
    }
    var reset = Number(headerValue(headers, "x-ratelimit-reset"));
    if (Number.isFinite(reset) && reset > 0)
      until = Math.max(until, reset * 1000);
    if (!until) until = now + DEFAULT_BACKOFF_MS;
    return Math.min(Math.max(until, now + MIN_BACKOFF_MS),
      now + MAX_BACKOFF_MS);
  }

  /* ---- checker core (deps injected for tests) ---- */
  function createChecker(deps) {
    var fetchFn = deps.fetchFn;
    var readState = deps.readState;
    var writeState = deps.writeState;
    var nowFn = deps.now || function () { return Date.now(); };
    var current = deps.currentVersion;
    var isEnabled = deps.isEnabled || function () {
      return Promise.resolve(true);
    };
    var inFlight = null;

    function result(status, state, extra) {
      var out = {
        status: status,
        state: state,
        currentVersion: current,
        latestVersion: state.latestVersion,
        newer: shouldShow(state, current, nowFn())
      };
      if (extra) for (var k in extra) out[k] = extra[k];
      return out;
    }
    function persist(state) {
      return Promise.resolve(writeState(state)).then(function () {
        return state;
      });
    }

    function check(opts) {
      var manual = !!(opts && opts.manual);
      if (inFlight) return inFlight; /* one request, however many taps */
      inFlight = Promise.all([
        Promise.resolve(readState()),
        Promise.resolve(isEnabled())
      ]).then(function (pair) {
        var state = sanitizeState(pair[0]);
        var enabled = pair[1] !== false;
        var now = nowFn();
        /* Opt-out stops AUTOMATIC checks. A manual tap is explicit
           consent for that one check, so it still runs. */
        if (!enabled && !manual) return result("disabled", state);
        if (state.backoffUntil > now)
          return result("backoff", state, { retryAfter: state.backoffUntil });
        if (!manual && !isCheckDue(state, now))
          return result("throttled", state);
        if (typeof fetchFn !== "function") return result("offline", state);

        var headers = {
          "Accept": "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28"
        };
        if (state.etag) headers["If-None-Match"] = state.etag;
        var attemptAt = now;
        var controller = typeof AbortController !== "undefined"
          ? new AbortController() : null;
        var timer = controller
          ? setTimeout(function () { controller.abort(); }, 8000) : 0;
        function fail(status, backoffMs) {
          clearTimeout(timer);
          state.attemptedAt = attemptAt;
          if (backoffMs) state.backoffUntil = nowFn() + backoffMs;
          return persist(state).then(function () {
            return result(status, state,
              state.backoffUntil ? { retryAfter: state.backoffUntil } : null);
          });
        }
        return Promise.resolve(fetchFn(LATEST_API, {
          method: "GET",
          headers: headers,
          credentials: "omit",
          referrerPolicy: "no-referrer",
          cache: "no-store",
          signal: controller ? controller.signal : undefined
        })).then(function (res) {
          var checkedAt = nowFn();
          state.attemptedAt = attemptAt;
          if (res && res.status === 304) {
            clearTimeout(timer);
            state.checkedAt = checkedAt;
            state.backoffUntil = 0;
            var etag304 = headerValue(res.headers, "etag");
            if (etag304) state.etag = etag304;
            return persist(state).then(function () {
              return result("not-modified", state);
            });
          }
          if (res && (res.status === 403 || res.status === 429)) {
            clearTimeout(timer);
            state.backoffUntil = backoffUntil(res.headers, checkedAt);
            return persist(state).then(function () {
              return result("rate-limited", state,
                { retryAfter: state.backoffUntil });
            });
          }
          if (!res || !res.ok) return fail("error", 6 * 60 * 60 * 1000);
          return Promise.resolve(res.json()).then(function (json) {
            clearTimeout(timer);
            var release = parseLatestRelease(json);
            if (!release) return fail("error", 6 * 60 * 60 * 1000);
            state.checkedAt = checkedAt;
            state.backoffUntil = 0;
            state.etag = headerValue(res.headers, "etag") || state.etag;
            state.latestVersion = release.version;
            state.latestUrl = release.releaseUrl;
            state.zipUrl = release.zipUrl;
            state.publishedAt = release.publishedAt;
            return persist(state).then(function () {
              return result(
                compareVersions(release.version, current) > 0
                  ? "update-available" : "up-to-date", state);
            });
          }, function () { return fail("error", 6 * 60 * 60 * 1000); });
        }, function () {
          /* Offline / DNS / aborted: silent for automatic checks.
             attemptedAt still throttles the next automatic try to
             tomorrow; a manual tap may retry sooner. */
          return fail("offline", 0);
        });
      }).then(function (out) {
        inFlight = null;
        return out;
      }, function () {
        inFlight = null;
        return result("error", emptyState());
      });
      return inFlight;
    }

    function mutate(fn) {
      return Promise.resolve(readState()).then(function (raw) {
        var state = sanitizeState(raw);
        fn(state);
        return persist(state).then(function () {
          return result("ok", state);
        });
      });
    }
    return {
      check: check,
      dismiss: function (version) {
        return mutate(function (state) {
          var parsed = parseVersion(version || state.latestVersion);
          if (parsed) state.dismissedVersion = parsed.version;
          state.remindVersion = "";
          state.remindAfter = 0;
        });
      },
      remindLater: function (version) {
        return mutate(function (state) {
          var parsed = parseVersion(version || state.latestVersion);
          if (parsed) {
            state.remindVersion = parsed.version;
            state.remindAfter = nowFn() + REMIND_MS;
          }
        });
      },
      status: function () {
        return Promise.all([
          Promise.resolve(readState()),
          Promise.resolve(isEnabled())
        ]).then(function (pair) {
          var state = sanitizeState(pair[0]);
          var enabled = pair[1] !== false;
          var out = result("ok", state, { enabled: enabled });
          /* Opted out = no badge/banner nagging from a cached find.
             A manual check response still shows the banner in that
             surface, because the user just asked. */
          if (!enabled) out.newer = false;
          return out;
        });
      }
    };
  }

  function statusText(out) {
    if (!out) return "";
    var latest = out.latestVersion || (out.state && out.state.latestVersion);
    var newerKnown = latest &&
      compareVersions(latest, out.currentVersion) > 0;
    switch (out.status) {
      case "update-available":
        return "Update available: v" + latest + " (you have v" +
          out.currentVersion + ") — manual install, never auto-installed.";
      case "not-modified":
      case "throttled":
        return newerKnown
          ? "Update available: v" + latest + " (you have v" +
            out.currentVersion + ") — manual install, never auto-installed."
          : "You're up to date (v" + out.currentVersion + ").";
      case "up-to-date":
        return "You're up to date (v" + out.currentVersion + ").";
      case "rate-limited":
      case "backoff":
        return "GitHub asked us to slow down — try again after " +
          new Date(out.retryAfter).toLocaleString() + ".";
      case "offline":
        return "Couldn't reach GitHub (offline?). Nothing was changed; " +
          "try Check for updates again when you're back online.";
      case "disabled":
        return "Automatic update checks are off.";
      default:
        return "Couldn't check for updates just now. You're on v" +
          out.currentVersion + "; the releases page link still works.";
    }
  }

  /* ---- shared banner UI (popup / options / capture) ----
     Expected ids: updateBanner, updateBannerText, updateGetBtn,
     updateRemindBtn, updateDismissBtn, updateCheckBtn, updateStatus.
     The background worker owns state + badge; surfaces only render
     and message it. Opening a surface never fetches — the daily
     alarm / install / startup check already ran in the worker. */
  function wireUpdateUi() {
    if (typeof document === "undefined" ||
        typeof chrome === "undefined" || !chrome.runtime) return;
    var banner = document.getElementById("updateBanner");
    var text = document.getElementById("updateBannerText");
    var getBtn = document.getElementById("updateGetBtn");
    var remindBtn = document.getElementById("updateRemindBtn");
    var dismissBtn = document.getElementById("updateDismissBtn");
    var checkBtn = document.getElementById("updateCheckBtn");
    var status = document.getElementById("updateStatus");
    if (!banner || !checkBtn) return;

    function render(out, force) {
      var state = (out && out.state) || emptyState();
      var latest = (out && out.latestVersion) || state.latestVersion;
      var show = !!latest && out && out.currentVersion &&
        compareVersions(latest, out.currentVersion) > 0 &&
        (force || out.newer);
      banner.hidden = !show;
      if (!show) return false;
      banner.dataset.version = latest;
      if (text) text.textContent = "⬆ Update available v" + latest +
        " — you're on v" + out.currentVersion + ".";
      if (getBtn) {
        var zipUrl = safeZipUrl(state.zipUrl);
        var releaseUrl = safeReleaseUrl(state.latestUrl) ||
          RELEASES_URL + "/tag/v" + latest;
        getBtn.href = zipUrl || releaseUrl;
        getBtn.textContent = zipUrl
          ? "Download v" + latest + " zip ↓" : "Get update ↗";
        /* Direct zip first, release notes beside it. */
        var notes = document.getElementById("updateNotesBtn");
        if (zipUrl && !notes) {
          notes = document.createElement("a");
          notes.id = "updateNotesBtn";
          notes.className = "btn ghost small";
          notes.target = "_blank";
          notes.rel = "noreferrer";
          notes.textContent = "Release notes ↗";
          getBtn.parentNode.insertBefore(notes, getBtn.nextSibling);
        }
        if (notes) {
          notes.href = releaseUrl;
          notes.hidden = !zipUrl;
        }
      }
      return true;
    }
    function send(type, done) {
      chrome.runtime.sendMessage(
        { type: type, version: banner.dataset.version || "" },
        function (out) {
          void chrome.runtime.lastError;
          if (done) done(out);
        });
    }
    checkBtn.addEventListener("click", function () {
      checkBtn.disabled = true;
      if (status) status.textContent = "Checking GitHub…";
      chrome.runtime.sendMessage(
        { type: "ew-update-check", manual: true }, function (out) {
          void chrome.runtime.lastError;
          checkBtn.disabled = false;
          if (!out) {
            if (status) status.textContent =
              "Couldn't check — reload the extension and try again.";
            return;
          }
          render(out, true);
          if (status) status.textContent = statusText(out);
        });
    });
    if (dismissBtn) dismissBtn.addEventListener("click", function () {
      send("ew-update-dismiss", function () {
        banner.hidden = true;
        if (status) status.textContent = "Dismissed for v" +
          banner.dataset.version + " — a newer release will show again.";
      });
    });
    if (remindBtn) remindBtn.addEventListener("click", function () {
      send("ew-update-remind", function () {
        banner.hidden = true;
        if (status) status.textContent = "Okay — reminding in 7 days " +
          "if v" + banner.dataset.version + " is still the latest.";
      });
    });
    chrome.runtime.sendMessage({ type: "ew-update-status" },
      function (out) {
        void chrome.runtime.lastError;
        if (out) render(out, false);
      });
  }

  var api = {
    RELEASES_URL: RELEASES_URL, LATEST_API: LATEST_API,
    ALARM_NAME: ALARM_NAME,
    CHECK_INTERVAL_MS: CHECK_INTERVAL_MS, REMIND_MS: REMIND_MS,
    STORAGE_KEY: STORAGE_KEY,
    parseVersion: parseVersion, compareVersions: compareVersions,
    parseLatestRelease: parseLatestRelease,
    emptyState: emptyState, sanitizeState: sanitizeState,
    shouldShow: shouldShow, isCheckDue: isCheckDue,
    backoffUntil: backoffUntil, createChecker: createChecker,
    statusText: statusText, wireUpdateUi: wireUpdateUi
  };
  root.EwUpdateCheck = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : this);
