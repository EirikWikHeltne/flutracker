// Google Analytics 4 behind a consent pop-up. Nothing is requested from Google before the visitor accepts.
// Switched off while GA_ID is empty: no pop-up, no footer link, no tracking.
(function () {
  const GA_ID = ""; // Measurement ID, "G-XXXXXXXXXX" (Google Analytics: Admin > Data streams). Not a secret.
  const HOST = "eirikwikheltne.github.io"; // only the published site is counted, not local copies
  const PATH = "/flutracker/"; // github.io is shared with other projects, so the cookies stay in this folder
  const KEY = "flu-consent";
  const DAYS = 180; // how long a choice (and the cookies) lasts before we ask again

  if (!/^G-[A-Z0-9]+$/.test(GA_ID) || location.hostname !== HOST) return;

  let memory = null; // used when the browser blocks localStorage
  const read = () => {
    let saved = memory;
    try { saved = JSON.parse(localStorage.getItem(KEY)) || memory; } catch (e) {}
    const fresh = saved && Date.now() - saved.time < DAYS * 864e5;
    return fresh && (saved.choice === "yes" || saved.choice === "no") ? saved.choice : null;
  };
  const save = (choice) => {
    memory = { choice, time: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch (e) {}
  };

  function gtag() { window.dataLayer.push(arguments); }
  let loaded = false;
  function start() {
    window["ga-disable-" + GA_ID] = false;
    if (loaded) return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    gtag("js", new Date());
    gtag("config", GA_ID, {
      allow_google_signals: false, allow_ad_personalization_signals: false,
      cookie_domain: "none", cookie_path: PATH, cookie_expires: DAYS * 86400,
    });
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    document.head.append(s);
  }
  function stop() {
    window["ga-disable-" + GA_ID] = true; // Google's own off switch, for a script that is already loaded
    document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter((n) => /^_ga(_|$)/.test(n))
      .forEach((n) => { document.cookie = n + "=; Max-Age=0; path=" + PATH; });
  }
  const track = (name) => { if (loaded && read() === "yes") gtag("event", name); };

  const box = document.createElement("div");
  box.className = "consent";
  box.hidden = true;
  box.setAttribute("role", "region");
  box.setAttribute("aria-labelledby", "consentTitle");
  box.innerHTML =
    '<p class="consent-title" id="consentTitle" tabindex="-1">May we count your visit?</p>' +
    "<p>We use analytics cookies to see how the tracker is used. Google Analytics loads only if you accept.</p>" +
    "<details><summary>What we collect</summary>" +
    "<p>Pages viewed, downloads, clicks, approximate location, device and browser, and the site you came from. " +
    "Google processes this for us and may do so outside the EEA. No advertising. " +
    "The cookies (_ga) last up to 6 months. You can change your mind under \u201cCookie settings\u201d at the bottom of the page. " +
    '<a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener">How Google uses the data</a></p></details>' +
    '<div class="consent-actions"><button class="btn" type="button" data-choice="no">Decline</button>' +
    '<button class="btn" type="button" data-choice="yes">Accept</button></div>';
  document.body.prepend(box); // first in the page, so keyboard users reach it first

  const settings = document.getElementById("cookieSettings");
  settings.hidden = false;
  let hideTimer, reopened = false;
  function show() {
    clearTimeout(hideTimer);
    const now = read();
    box.querySelectorAll("[data-choice]").forEach((b) => {
      if (now) b.setAttribute("aria-pressed", b.dataset.choice === now); else b.removeAttribute("aria-pressed");
    });
    box.hidden = false;
    void box.offsetWidth;
    box.classList.add("in");
  }
  function hide() {
    box.classList.remove("in");
    hideTimer = setTimeout(() => { box.hidden = true; }, 300);
    if (reopened) settings.focus();
    reopened = false;
  }
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-choice]");
    if (!b) return;
    save(b.dataset.choice);
    if (b.dataset.choice === "yes") start(); else stop();
    hide();
  });
  settings.addEventListener("click", () => { reopened = true; show(); document.getElementById("consentTitle").focus(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden && read()) hide(); }); // a first choice has to be made

  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[download], #copyLink");
    if (a) track(a.id === "copyLink" ? "copy_link" : /\.xlsx$/.test(a.getAttribute("href")) ? "download_excel" : "download_email");
  });

  const choice = read();
  if (choice === "yes") start();
  else { stop(); if (!choice) show(); }
})();
