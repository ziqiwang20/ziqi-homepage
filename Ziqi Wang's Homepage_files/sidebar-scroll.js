/* Smooth two-way sticky sidebar.
   When the left column is taller than the window, it scrolls along with the page
   until its bottom (scrolling down) or its top (scrolling up) comes into view,
   then stays put.

   Two states, both plain `position: sticky` with a top inset:
   - "pinned": the stylesheet default (top: 90px, no margin). The sidebar's top stays in view.
   - "free":   margin-top holds the sidebar where it currently is on the page, and
               top = window height - sidebar height - GAP (negative). It moves with the
               page and the browser pins its bottom once that comes into view.
   Scrolling down from "pinned" switches to "free". Scrolling up in "free" moves with
   the page until the sidebar's top reaches 90px, then switches back to "pinned". */
(function () {
  var aside = document.querySelector(".profile-card");
  var shell = aside && aside.parentElement;
  if (!aside || !shell) return;

  var TOP = 90;   /* matches .profile-card { top: 90px } */
  var GAP = 16;   /* space kept below the sidebar */
  var state = "pinned";
  var tall = false;
  var lastY = window.scrollY;
  var lastDir = 0;
  var ticking = false;

  aside.style.overflowAnchor = "none";

  function pin() {
    state = "pinned";
    aside.style.marginTop = "";
    aside.style.top = "";
  }

  /* Hold the sidebar exactly where it is now, then let it move with the page. */
  function free() {
    var cs = getComputedStyle(shell);
    var padTop = parseFloat(cs.paddingTop) || 0;
    var padBottom = parseFloat(cs.paddingBottom) || 0;
    var h = aside.offsetHeight;
    var offset = aside.getBoundingClientRect().top - (shell.getBoundingClientRect().top + padTop);
    var room = shell.clientHeight - padTop - padBottom - h;
    aside.style.marginTop = Math.max(0, Math.min(offset, room)) + "px";
    aside.style.top = (window.innerHeight - h - GAP) + "px";
    state = "free";
  }

  function measure() {
    pin();
    tall = getComputedStyle(aside).position === "sticky" &&
      aside.offsetHeight > window.innerHeight - TOP - GAP;
    lastY = window.scrollY;
    lastDir = 0;
  }

  function update() {
    ticking = false;
    var y = window.scrollY;
    var dir = y > lastY ? 1 : y < lastY ? -1 : 0;
    lastY = y;
    if (!tall || !dir) return;

    if (dir > 0) {
      if (state === "pinned" || lastDir < 0) free();
    } else if (state === "free") {
      if (lastDir > 0) free();   /* re-anchor where it is (it may have been bottom-pinned) */
      if (aside.getBoundingClientRect().top >= TOP) pin();
    }
    lastDir = dir;
  }

  window.addEventListener("scroll", function () {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  }, { passive: true });

  var resizeTimer;
  function remeasure() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(measure, 100);
  }
  window.addEventListener("resize", remeasure);
  if (window.ResizeObserver) new ResizeObserver(remeasure).observe(aside);
  measure();
}());
