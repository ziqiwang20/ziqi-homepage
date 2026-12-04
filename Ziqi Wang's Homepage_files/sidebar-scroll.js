/* Smooth two-way sticky sidebar.
   When the left column is taller than the window, it scrolls along with the page
   until its bottom (scrolling down) or its top (scrolling up) comes into view,
   then stays put. Styles change only when the scroll direction flips, so the
   scrolling itself stays native and smooth. */
(function () {
  var aside = document.querySelector(".profile-card");
  var shell = aside && aside.parentElement;
  if (!aside || !shell) return;

  var TOP = 90;   /* matches .profile-card { top: 90px } */
  var GAP = 16;   /* space kept below the sidebar */
  var mode = "";
  var tall = false;
  var lastY = window.scrollY;
  var ticking = false;

  function reset() {
    mode = "";
    aside.style.marginTop = "";
    aside.style.top = "";
    aside.style.bottom = "";
  }

  function measure() {
    reset();
    tall = getComputedStyle(aside).position === "sticky" &&
      aside.offsetHeight > window.innerHeight - TOP - GAP;
  }

  function setMode(next) {
    if (next === mode) return;
    var cs = getComputedStyle(shell);
    var padTop = parseFloat(cs.paddingTop) || 0;
    var room = shell.clientHeight - padTop - (parseFloat(cs.paddingBottom) || 0) - aside.offsetHeight;
    var offset = aside.getBoundingClientRect().top - (shell.getBoundingClientRect().top + padTop);
    var h = aside.offsetHeight;
    var vh = window.innerHeight;

    aside.style.marginTop = Math.max(0, Math.min(offset, room)) + "px";
    if (next === "down") {
      aside.style.top = (vh - h - GAP) + "px";
      aside.style.bottom = "auto";
    } else {
      aside.style.top = "auto";
      aside.style.bottom = (vh - h - TOP) + "px";
    }
    mode = next;
  }

  function update() {
    ticking = false;
    var y = window.scrollY;
    if (tall) {
      if (y > lastY) setMode("down");
      else if (y < lastY) setMode("up");
    }
    lastY = y;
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
    resizeTimer = setTimeout(function () {
      measure();
      lastY = window.scrollY;
    }, 100);
  }
  window.addEventListener("resize", remeasure);
  if (window.ResizeObserver) new ResizeObserver(remeasure).observe(aside);
  measure();
}());
