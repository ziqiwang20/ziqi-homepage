/* Slow-parallax sidebar.
   When the left column is taller than the window, it no longer pins. Instead it
   drifts down at a slower, steady rate as the page scrolls, so its bottom (the
   visitors box) arrives in view exactly when the page reaches its end.

   The drift distance is measured here and handed to CSS as --sidebar-drift.
   Browsers with scroll-driven animations (animation-timeline: scroll()) run the
   drift natively, in step with the scroll; others get a requestAnimationFrame fallback.
   If the sidebar fits in the window, the stylesheet's normal sticky behaviour is kept. */
(function () {
  var aside = document.querySelector(".profile-card");
  var shell = aside && aside.parentElement;
  if (!aside || !shell) return;

  var TOP = 90;   /* matches .profile-card { top: 90px } */
  var GAP = 16;   /* space kept below the sidebar at the end of the page */
  var native = !!(window.CSS && CSS.supports && CSS.supports("animation-timeline: scroll()"));
  var active = false;
  var shift = 0;
  var ticking = false;

  function maxScroll() {
    return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  }

  function apply() {
    ticking = false;
    if (!active || native) return;
    var m = maxScroll();
    var p = m > 0 ? Math.min(1, Math.max(0, window.scrollY / m)) : 0;
    aside.style.transform = "translate3d(0," + (p * shift).toFixed(1) + "px,0)";
  }

  function measure() {
    aside.classList.remove("is-drifting");
    aside.style.transform = "";
    aside.style.removeProperty("--sidebar-drift");
    active = false;

    /* Narrow layouts make the sidebar static: leave them alone. */
    if (getComputedStyle(aside).position !== "sticky") return;

    var vh = window.innerHeight;
    var h = aside.offsetHeight;
    if (h <= vh - TOP - GAP) return;   /* fits: keep the normal sticky sidebar */

    var cs = getComputedStyle(shell);
    var padTop = parseFloat(cs.paddingTop) || 0;
    var padBottom = parseFloat(cs.paddingBottom) || 0;
    var start = shell.getBoundingClientRect().top + window.scrollY + padTop;
    var room = shell.clientHeight - padTop - padBottom - h;
    /* At the end of the page the sidebar's bottom should sit GAP above the window's bottom. */
    shift = Math.max(0, Math.min(room, maxScroll() + vh - GAP - h - start));

    aside.style.setProperty("--sidebar-drift", shift.toFixed(1) + "px");
    aside.classList.add("is-drifting");
    active = true;
    apply();
  }

  if (!native) {
    window.addEventListener("scroll", function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(apply);
      }
    }, { passive: true });
  }

  var timer;
  function remeasure() {
    clearTimeout(timer);
    timer = setTimeout(measure, 100);
  }
  window.addEventListener("resize", remeasure);
  window.addEventListener("load", remeasure);
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(remeasure);
    ro.observe(aside);
    ro.observe(document.body);
  }
  measure();
}());
