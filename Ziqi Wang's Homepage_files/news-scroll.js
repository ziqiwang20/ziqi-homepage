/* Home page news box: tall enough for the newest five items; older ones are reached by
   scrolling inside the box. The bottom fade shows only while there is more below. */
(function () {
  var VISIBLE = 5;
  var PEEK = 22; /* px of the sixth item left showing */
  var box = document.querySelector(".news-scroll");
  if (!box) return;
  var items = box.querySelectorAll(".news-list > li");

  function fit() {
    if (items.length <= VISIBLE) {
      box.style.maxHeight = "none";
    } else {
      /* Five full items plus a sliver of the sixth, which sits under the fade as a "more" hint. */
      var next = items[VISIBLE];
      var top = box.getBoundingClientRect().top - box.scrollTop;
      box.style.maxHeight = Math.ceil(next.getBoundingClientRect().top - top + PEEK) + "px";
    }
    edge();
  }

  function edge() {
    box.classList.toggle("has-more", box.scrollTop + box.clientHeight < box.scrollHeight - 4);
  }

  box.addEventListener("scroll", edge, { passive: true });
  window.addEventListener("resize", fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  fit();
})();
