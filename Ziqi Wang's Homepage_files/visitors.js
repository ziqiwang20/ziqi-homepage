/* Visitor map + ranked flag list widget.
   Reads data/visitors.json (written daily by .github/workflows/update-visitors.yml).
   The widget stays hidden until that file exists. Add ?visitors-demo to the URL to preview with sample data.
   On wide screens it sits in the left sidebar; on narrow screens it moves to the end of the page, above the footer. */
(function () {
  var box = document.getElementById("visitors");
  if (!box || typeof VISITOR_MAP === "undefined") return;

  var sidebarHome = box.parentNode;
  var footer = document.querySelector(".content .site-footer");
  var narrow = window.matchMedia("(max-width: 900px)");
  function place() {
    if (narrow.matches && footer) {
      if (box.nextSibling !== footer) footer.parentNode.insertBefore(box, footer);
    } else if (box.parentNode !== sidebarHome) {
      sidebarHome.appendChild(box);
    }
  }
  place();
  if (narrow.addEventListener) narrow.addEventListener("change", place);
  else if (narrow.addListener) narrow.addListener(place);

  var M = VISITOR_MAP;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var FLAG_URL = "https://cdn.jsdelivr.net/npm/flag-icons@7.2.3/flags/4x3/";
  var TOP_N = 10;
  var demo = /[?&]visitors-demo\b/.test(location.search);

  var SAMPLE = {
    updated: new Date().toISOString().slice(0, 10),
    total: 12483,
    countries: [
      ["AU", "Australia", 3120], ["CN", "China", 2410], ["US", "United States", 1890],
      ["GB", "United Kingdom", 760], ["DE", "Germany", 540], ["IN", "India", 480],
      ["JP", "Japan", 410], ["SG", "Singapore", 330], ["CA", "Canada", 300],
      ["KR", "South Korea", 260], ["FR", "France", 210], ["NL", "Netherlands", 150],
      ["BR", "Brazil", 120], ["NZ", "New Zealand", 110], ["IT", "Italy", 95]
    ].map(function (c) { return { code: c[0], name: c[1], visitors: c[2] }; })
  };

  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function svgNode(tag, attrs) {
    var n = document.createElementNS(SVG_NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  function render(data) {
    var countries = (data.countries || []).filter(function (c) {
      return /^[A-Z]{2}$/.test(c.code) && c.visitors > 0;
    }).sort(function (a, b) { return b.visitors - a.visitors; });
    if (!countries.length) return;

    var max = countries[0].visitors;
    var total = data.total || countries.reduce(function (s, c) { return s + c.visitors; }, 0);

    /* Map */
    var svg = svgNode("svg", { viewBox: "0 0 " + M.w + " " + M.h, role: "img", "aria-label": "World map of visitor locations" });
    svg.appendChild(svgNode("path", { "class": "vis-ocean", d: M.sphere }));
    svg.appendChild(svgNode("path", { "class": "vis-land", d: M.land }));
    var dots = {};
    countries.forEach(function (c) {
      var p = M.pts[c.code];
      if (!p) return;
      var dot = svgNode("circle", { "class": "vis-dot", cx: p[0], cy: p[1], r: (2.2 + Math.sqrt(c.visitors / max) * 7.5).toFixed(1) });
      dots[c.code] = dot;
      svg.appendChild(dot);
    });
    box.querySelector(".visitors-map").appendChild(svg);

    /* Summary */
    box.querySelector('[data-vis="total"]').textContent = total.toLocaleString("en");
    box.querySelector('[data-vis="countries"]').textContent = countries.length;

    /* Ranked list with bars */
    var list = box.querySelector(".visitors-list");
    countries.slice(0, TOP_N).forEach(function (c, i) {
      var row = node("li", "vis-row");
      row.setAttribute("data-code", c.code);

      var flag = node("img", "vis-flag");
      flag.alt = "";
      flag.loading = "lazy";
      flag.decoding = "async";
      flag.onerror = function () { this.removeAttribute("src"); };
      flag.src = FLAG_URL + c.code.toLowerCase() + ".svg";

      var name = node("span", "vis-name", c.name);
      name.title = c.name;

      var bar = node("span", "vis-bar");
      var fill = node("i");
      fill.style.width = (c.visitors / max * 100).toFixed(1) + "%";
      bar.appendChild(fill);

      row.appendChild(node("span", "vis-rank", i + 1));
      row.appendChild(flag);
      row.appendChild(name);
      row.appendChild(node("span", "vis-count", c.visitors.toLocaleString("en")));
      row.appendChild(bar);
      row.appendChild(node("span", "vis-share", (c.visitors / total * 100).toFixed(1) + "%"));
      list.appendChild(row);
    });

    list.addEventListener("mouseover", function (e) {
      var row = e.target.closest(".vis-row");
      for (var code in dots) dots[code].classList.toggle("is-hot", !!row && row.getAttribute("data-code") === code);
    });
    list.addEventListener("mouseleave", function () {
      for (var code in dots) dots[code].classList.remove("is-hot");
    });

    /* Footer */
    var parts = [];
    var more = countries.length - TOP_N;
    if (more > 0) parts.push("+" + more + " more " + (more === 1 ? "country" : "countries"));
    if (demo) parts.push("Sample data (preview)");
    else if (data.updated) {
      var d = new Date(data.updated + "T00:00:00");
      if (!isNaN(d)) parts.push("Updated " + d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }));
    }
    box.querySelector(".visitors-foot").textContent = parts.join(" · ");

    box.hidden = false;
  }

  if (demo) {
    render(SAMPLE);
    return;
  }
  fetch("./data/visitors.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(render)
    .catch(function () { /* No data yet: keep the widget hidden. */ });
}());
