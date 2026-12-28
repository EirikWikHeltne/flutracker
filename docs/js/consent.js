/* Cookie consent and Google Analytics 4.
 *
 * Nothing is sent to Google until the visitor clicks "Accept": gtag.js is only
 * loaded after consent (Consent Mode v2, everything denied by default). The choice
 * is kept in localStorage for 12 months; "Cookie settings" in the footer reopens it.
 *
 * The measurement ID lives in <meta name="ga-measurement-id"> in index.html.
 * With no valid ID the pop-up is not shown and nothing is tracked.
 */
(function () {
  "use strict";
  var KEY = "flu-consent";
  var MAX_AGE = 365 * 24 * 3600 * 1000;
  var meta = document.querySelector('meta[name="ga-measurement-id"]');
  var GA_ID = meta ? meta.content.trim() : "";
  if (!/^G-[A-Z0-9]{4,}$/.test(GA_ID)) return;

  var box = document.getElementById("consent");
  var settings = document.getElementById("cookieSettings");
  if (!box) return;

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag("consent", "default", {
    ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
    analytics_storage: "denied", wait_for_update: 500
  });

  function read() {
    try {
      var c = JSON.parse(localStorage.getItem(KEY) || "null");
      if (c && (c.v === "granted" || c.v === "denied") && Date.now() - c.t < MAX_AGE) return c.v;
    } catch (e) {}
    return null;
  }
  function save(v) { try { localStorage.setItem(KEY, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {} }

  var loaded = false;
  function start() {
    gtag("consent", "update", { analytics_storage: "granted" });
    if (loaded) return;
    loaded = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA_ID);
    document.head.appendChild(s);
    gtag("js", new Date());
    gtag("config", GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
  }
  function stop() {
    gtag("consent", "update", { analytics_storage: "denied" });
    // Remove the Analytics cookies this site set earlier.
    document.cookie.split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (/^_ga/.test(name)) {
        var host = location.hostname;
        ["", "; domain=" + host, "; domain=." + host].forEach(function (d) {
          document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + d;
        });
      }
    });
  }

  var lastFocus = null;
  function show() {
    lastFocus = document.activeElement;
    box.hidden = false;
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add("in"); }); });
  }
  function hide() {
    box.classList.remove("in");
    var done = function () { box.hidden = true; };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) done(); else setTimeout(done, 260);
    if (lastFocus && lastFocus.focus && lastFocus !== document.body) lastFocus.focus();
  }
  function choose(v) {
    save(v);
    if (v === "granted") start(); else stop();
    hide();
  }

  box.querySelector("[data-consent=accept]").addEventListener("click", function () { choose("granted"); });
  box.querySelector("[data-consent=decline]").addEventListener("click", function () { choose("denied"); });
  box.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });
  if (settings) {
    settings.hidden = false;
    settings.addEventListener("click", function (e) { e.preventDefault(); show(); box.querySelector("[data-consent=accept]").focus(); });
  }

  var choice = read();
  if (choice === "granted") start();
  else if (choice === null) setTimeout(show, 900);

  // Events for the things the team wants to count. gtag only sends them after consent.
  function track(name, params) { if (loaded) gtag("event", name, params || {}); }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a, button");
    if (!a) return;
    if (a.matches("a[download]")) {
      var href = a.getAttribute("href") || "";
      track("file_download", { file_name: href.split("/").pop(), file_extension: href.split(".").pop(), link_text: (a.textContent || "").trim() });
    } else if (a.matches('a[href$="email_latest.html"]')) {
      track("preview_email");
    } else if (a.id === "copyLink") {
      track("share", { method: "copy_link" });
    } else if (a.closest(".seg")) {
      track("select_view", { control: a.closest(".seg").id, value: (a.textContent || "").trim() });
    }
  }, true);
})();
