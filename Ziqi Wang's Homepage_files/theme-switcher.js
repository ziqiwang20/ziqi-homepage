/* Day/night theme.
   By default the theme follows the visitor's own local time: day mode from 6:00 to 20:00,
   night mode otherwise. (The small script in each page's <head> applies it before the page draws.)
   If the visitor clicks the toggle, their choice is kept until the next switch-over time
   (the next 6:00 or 20:00), then the automatic schedule takes over again.
   An open page also switches by itself when the time comes. */
(function () {
  var root = document.documentElement;
  var storageKey = "ziqi-color-theme";
  var DAY_START = 6;
  var NIGHT_START = 20;
  var toggle = document.querySelector(".theme-toggle");

  if (!toggle) return;

  function autoTheme(now) {
    var h = now.getHours();
    return h >= DAY_START && h < NIGHT_START ? "light" : "dark";
  }

  /* The next 6:00 or 20:00 after now, in the visitor's local time. */
  function nextSwitch(now) {
    var t = new Date(now.getTime());
    t.setMinutes(0, 0, 0);
    var h = now.getHours();
    if (h < DAY_START) t.setHours(DAY_START);
    else if (h < NIGHT_START) t.setHours(NIGHT_START);
    else { t.setDate(t.getDate() + 1); t.setHours(DAY_START); }
    return t.getTime();
  }

  function savedChoice() {
    try {
      var s = (localStorage.getItem(storageKey) || "").split("|");
      if (+s[1] > Date.now() && (s[0] === "light" || s[0] === "dark")) return s[0];
    } catch (error) {
      // Storage unavailable: fall back to the automatic schedule.
    }
    return null;
  }

  function setTheme(theme, remember) {
    var isDark = theme === "dark";
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    toggle.setAttribute("aria-pressed", String(isDark));
    toggle.setAttribute("aria-label", isDark ? "Switch to day mode" : "Switch to night mode");
    toggle.title = isDark ? "Switch to day mode" : "Switch to night mode";

    if (remember) {
      try {
        localStorage.setItem(storageKey, theme + "|" + nextSwitch(new Date()));
      } catch (error) {
        // Theme switching still works when browser storage is unavailable.
      }
    }
  }

  setTheme(root.dataset.theme === "dark" ? "dark" : "light", false);

  toggle.addEventListener("click", function () {
    setTheme(root.dataset.theme === "dark" ? "light" : "dark", true);
  });

  /* Keep an open page on schedule (checked each minute and when the tab comes back into view). */
  function refresh() {
    var theme = savedChoice() || autoTheme(new Date());
    if (theme !== root.dataset.theme) setTheme(theme, false);
  }
  setInterval(refresh, 60000);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) refresh();
  });
}());
