/* Visitor map + ranked flag list widget.
   Reads data/visitors.json (written twice a day by .github/workflows/update-visitors.yml).
   The widget stays hidden until that file exists. Add ?visitors-demo to the URL to preview with sample data.
   On wide screens it sits in the left sidebar; on narrow screens it moves to the end of the page, above the footer.
   Dots sit at visitors' cities when the data has them ("places"), otherwise at country centres.
   Clicking a dot (or a row) selects that country: its row and all its dots are highlighted. */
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

  /* Natural Earth projection, fitted to the map's width exactly as the map data was generated. */
  var K = M.w / (2 * Math.PI * 0.8707);
  function raw(l, p) {
    var p2 = p * p, p4 = p2 * p2;
    return [
      l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
      p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)))
    ];
  }
  var TY = K * raw(0, Math.PI / 2)[1];
  function project(lat, lon) {
    var r = raw(lon * Math.PI / 180, lat * Math.PI / 180);
    return [M.w / 2 + K * r[0], TY - K * r[1]];
  }

  var SAMPLE = {
    updated: new Date().toISOString().slice(0, 10),
    total: 12483,
    countries: [
      ["AU", "Australia", 3120], ["CN", "China", 2410], ["US", "United States", 1890],
      ["GB", "United Kingdom", 760], ["DE", "Germany", 540], ["IN", "India", 480],
      ["JP", "Japan", 410], ["SG", "Singapore", 330], ["CA", "Canada", 300],
      ["KR", "South Korea", 260], ["FR", "France", 210], ["NL", "Netherlands", 150],
      ["BR", "Brazil", 120], ["NZ", "New Zealand", 110], ["IT", "Italy", 95]
    ].map(function (c) { return { code: c[0], name: c[1], visitors: c[2] }; }),
    places: [
      ["AU", "Melbourne", -37.81, 144.96, 1900], ["AU", "Sydney", -33.87, 151.21, 800], ["AU", "Brisbane", -27.47, 153.03, 420],
      ["CN", "Beijing", 39.9, 116.4, 900], ["CN", "Shanghai", 31.23, 121.47, 800], ["CN", "Shenzhen", 22.54, 114.06, 710],
      ["US", "New York", 40.71, -74.01, 700], ["US", "San Francisco", 37.77, -122.42, 650], ["US", "Boston", 42.36, -71.06, 540],
      ["GB", "London", 51.51, -0.13, 600], ["GB", "Cambridge", 52.2, 0.12, 160],
      ["DE", "Berlin", 52.52, 13.4, 300], ["DE", "Munich", 48.14, 11.58, 240],
      ["IN", "Bengaluru", 12.97, 77.59, 480], ["JP", "Tokyo", 35.68, 139.69, 410], ["SG", "Singapore", 1.29, 103.85, 330],
      ["CA", "Toronto", 43.65, -79.38, 300], ["KR", "Seoul", 37.57, 126.98, 260], ["FR", "Paris", 48.86, 2.35, 210],
      ["NL", "Amsterdam", 52.37, 4.9, 150], ["BR", "São Paulo", -23.55, -46.63, 120], ["NZ", "Auckland", -36.85, 174.76, 110],
      ["IT", "", null, null, 95]
    ].map(function (p) {
      var o = { code: p[0], city: p[1], visitors: p[4] };
      if (p[2] != null) { o.lat = p[2]; o.lon = p[3]; }
      return o;
    })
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

  /* One dot per located city. Visitors without a shown city are pooled: into the country's
     biggest city dot when it has one (so no misleading dot appears at the country's geographic
     centre), otherwise into a single dot at the country centre.
     Every dot is labelled with its country and the country's total: the dot's position (and size)
     shows where in the country visitors came from, but counts are always reported per country. */
  function mapPoints(countries, places) {
    var names = {}, totals = {}, pts = [], pooled = {}, hasCity = {};
    countries.forEach(function (c) { names[c.code] = c.name; totals[c.code] = c.visitors; });
    (places || []).forEach(function (p) {
      if (!names[p.code] || !(p.visitors > 0)) return;
      if (typeof p.lat === "number" && typeof p.lon === "number") {
        var xy = project(p.lat, p.lon);
        hasCity[p.code] = true;
        pts.push({ code: p.code, label: names[p.code], visitors: p.visitors, x: xy[0], y: xy[1] });
      } else {
        pooled[p.code] = (pooled[p.code] || 0) + p.visitors;
      }
    });
    /* Countries without any city rows (or old data without "places") go to the centre. */
    countries.forEach(function (c) {
      if (!hasCity[c.code] && !pooled[c.code]) pooled[c.code] = c.visitors;
    });
    Object.keys(pooled).forEach(function (code) {
      if (hasCity[code]) {
        var biggest = null;
        pts.forEach(function (q) { if (q.code === code && (!biggest || q.visitors > biggest.visitors)) biggest = q; });
        biggest.visitors += pooled[code];
        return;
      }
      var p = M.pts[code];
      if (p) pts.push({ code: code, label: names[code], visitors: pooled[code], x: p[0], y: p[1] });
    });
    pts.forEach(function (q) { q.total = totals[q.code]; });
    return pts.sort(function (a, b) { return b.visitors - a.visitors; }); /* big dots drawn first, underneath */
  }

  function render(data) {
    var countries = (data.countries || []).filter(function (c) {
      return /^[A-Z]{2}$/.test(c.code) && c.visitors > 0;
    }).sort(function (a, b) { return b.visitors - a.visitors; });
    if (!countries.length) return;

    var max = countries[0].visitors;
    var total = data.total || countries.reduce(function (s, c) { return s + c.visitors; }, 0);

    /* Map */
    var mapBox = box.querySelector(".visitors-map");
    var svg = svgNode("svg", { viewBox: "0 0 " + M.w + " " + M.h, role: "img", "aria-label": "World map of visitor locations" });
    if (data.credits) {
      var credit = svgNode("title", {});
      credit.textContent = data.credits;
      svg.appendChild(credit);
    }
    svg.appendChild(svgNode("path", { "class": "vis-ocean", d: M.sphere }));
    svg.appendChild(svgNode("path", { "class": "vis-land", d: M.land }));

    /* Big dots get a soft ring fill (clear centre, stronger rim) so smaller city dots
       beneath or beside them stay visible. Stop colours come from CSS (--vis-dot). */
    var defs = svgNode("defs", {});
    var grad = svgNode("radialGradient", { id: "vis-ring-fill", cx: "50%", cy: "50%", r: "50%" });
    [["0%", "vis-ring-0"], ["55%", "vis-ring-1"], ["100%", "vis-ring-2"]].forEach(function (s) {
      grad.appendChild(svgNode("stop", { offset: s[0], "class": s[1] }));
    });
    defs.appendChild(grad);
    svg.appendChild(defs);

    var pts = mapPoints(countries, data.places);
    var dotMax = pts.reduce(function (m, p) { return Math.max(m, p.visitors); }, 1);
    var pins = [];
    pts.forEach(function (p) {
      var r = 2.2 + Math.sqrt(p.visitors / dotMax) * 5.3;
      var cx = p.x.toFixed(1), cy = p.y.toFixed(1);
      var g = svgNode("g", {
        "class": "vis-pin", "data-code": p.code, tabindex: "0", role: "button",
        "aria-label": p.label + ": " + p.total.toLocaleString("en") + " visitors"
      });
      g.appendChild(svgNode("circle", { "class": "vis-hit", cx: cx, cy: cy, r: Math.max(r, 7).toFixed(1) }));
      g.appendChild(svgNode("circle", { "class": r >= 4.5 ? "vis-dot is-ring" : "vis-dot", cx: cx, cy: cy, r: r.toFixed(1) }));
      g.visPoint = p;
      pins.push(g);
      svg.appendChild(g);
    });
    mapBox.appendChild(svg);

    var tip = node("div", "vis-tip");
    tip.setAttribute("aria-hidden", "true");
    mapBox.appendChild(tip);

    /* Summary */
    box.querySelector('[data-vis="total"]').textContent = total.toLocaleString("en");
    box.querySelector('[data-vis="countries"]').textContent = countries.length;

    /* Ranked list with bars */
    var list = box.querySelector(".visitors-list");
    var rows = {};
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
      rows[c.code] = row;
      list.appendChild(row);
    });

    /* Highlighting. Hover previews a country; a click selects it until clicked again or elsewhere. */
    var selCode = null, selPin = null;

    function highlight(code) {
      pins.forEach(function (g) { g.lastChild.classList.toggle("is-hot", g.getAttribute("data-code") === code); });
      for (var c in rows) rows[c].classList.toggle("is-active", c === code);
    }
    function showTip(g) {
      if (!g) { tip.classList.remove("is-on"); return; }
      var p = g.visPoint;
      tip.textContent = p.label + " · " + p.total.toLocaleString("en");
      tip.style.left = (p.x / M.w * 100).toFixed(2) + "%";
      tip.style.top = (p.y / M.h * 100).toFixed(2) + "%";
      tip.classList.toggle("is-below", p.y / M.h < 0.3);
      tip.classList.toggle("is-left", p.x / M.w < 0.3);
      tip.classList.toggle("is-right", p.x / M.w > 0.7);
      tip.classList.add("is-on");
    }
    function restore() {
      highlight(selCode);
      showTip(selPin);
    }
    function select(code, pin) {
      selCode = code;
      selPin = pin || null;
      restore();
      var row = code && rows[code];
      if (row && pin) row.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    function pinOf(e) { return e.target.closest ? e.target.closest(".vis-pin") : null; }

    svg.addEventListener("click", function (e) {
      var g = pinOf(e);
      if (!g || g === selPin) select(null);
      else select(g.getAttribute("data-code"), g);
    });
    svg.addEventListener("keydown", function (e) {
      var g = pinOf(e);
      if (!g || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      if (g === selPin) select(null); else select(g.getAttribute("data-code"), g);
    });
    svg.addEventListener("mouseover", function (e) {
      var g = pinOf(e);
      if (!g) return;
      highlight(g.getAttribute("data-code"));
      showTip(g);
    });
    svg.addEventListener("mouseleave", restore);

    list.addEventListener("mouseover", function (e) {
      var row = e.target.closest(".vis-row");
      if (row) highlight(row.getAttribute("data-code"));
    });
    list.addEventListener("mouseleave", restore);
    list.addEventListener("click", function (e) {
      var row = e.target.closest(".vis-row");
      if (!row) return;
      var code = row.getAttribute("data-code");
      select(code === selCode && !selPin ? null : code);
    });

    /* Footer */
    var parts = [];
    var more = countries.length - TOP_N;
    if (more > 0) parts.push("+" + more + " more " + (more === 1 ? "country" : "countries"));
    if (demo) parts.push("Sample data (preview)");
    else if (data.updated) {
      var d = new Date(String(data.updated).slice(0, 10) + "T00:00:00");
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
