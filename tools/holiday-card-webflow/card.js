/*
 * The Embassy of the Free Mind's holiday card, for the Webflow page.
 * A plain-script port of components/projects/heads-in-harmony (HolidayCard,
 * WishTree, AirCanvas, CanalReflection). build.mjs fills in __SPOTS__ and the
 * image URLs, and minifies it into dist/footer.html.
 *
 * The page holds:
 *   <div id="hc-card" data-api="https://…/wishes"></div>
 *   a Collection List of the Holiday Wishes collection (published items only,
 *   oldest first), each item carrying data-hc-wish="…" data-hc-from="…".
 */
(function () {
  var root = document.getElementById("hc-card");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "1";

  var IMG = __IMG__;
  var SPOTS = __SPOTS__;
  var TREE_W = 1247;
  var TREE_H = 1571;
  var MAX_WISH = 200;
  var MAX_FROM = 40;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var OPENS = ["quick"];
  // data-mode="home": the homepage teaser. No letter and no form: the tree
  // with its messages, and two links to the full card (data-href).
  var HOME = root.dataset.mode === "home";
  var HREF = root.dataset.href || "/happy-holidays";

  function el(tag, cls, attrs, kids) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    (kids || []).forEach(function (c) {
      n.append(c);
    });
    return n;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  // ---- the letter, as sent by the client ----
  var LETTER =
    '<header class="hc-head"><span class="hc-sun" aria-hidden="true"></span>' +
    '<span class="hc-wordmark" role="img" aria-label="Embassy of the Free Mind"></span>' +
    '<span class="hc-address">Keizersgracht 123, Amsterdam</span></header>' +
    '<p class="hc-date">December 2026</p>' +
    '<p class="hc-dear">Dear Friend of the Embassy of the Free Mind,</p>' +
    "<p>As 2026 comes to a close, we wish to extend our most heartfelt gratitude to each and every one of you. The presence, generosity, and unwavering support from our international community has meant a great deal to us this year. As we enter a time of celebration, we wish you and your loved ones a peaceful holiday season. We look forward to what we will build together in 2027 and beyond.</p>" +
'<p class="hc-signoff">With love,<br>The Embassy of the Free Mind</p>';

  var open = new URLSearchParams(location.search).get("open");
  if (OPENS.indexOf(open) < 0) open = root.dataset.open || "quick";

  var panels = "";
  for (var i = 0; i < 3; i++) {
    panels +=
      '<div class="hc-panel" data-i="' + i + '" aria-hidden="true"><div class="hc-face"><div class="hc-text">' + LETTER + "</div></div>" +
      (i !== 1 ? '<div class="hc-back"></div>' : "") +
      "</div>";
  }

  // The homepage heading and button, in the Embassy site's own paragraph
  // (Paragraph Large1) and button (button gold) styles. On a phone they sit above the street
  // (a copy before it), on desktop beside the tree.
  var HOME_CTA =
    '<div class="hc-wishForm hc-homeCta"><h2 id="hc-wish-title" class="hc-wishTitle">Happy Holidays from the Embassy</h2>' +
    '<p class="paragraph-large1 mb-2-1">Thank you for being part of our international community this year. We wish you and your loved ones a peaceful holiday season.</p>' +
    '<div class="hc-ctas"><a class="button gold w-button" href="' + esc(HREF) + '">Read our holiday message and leave a reply</a></div></div>';

  root.innerHTML =
    '<div class="hc-wrap" data-open="' + open + '"' + (HOME ? ' data-mode="home"' + (root.dataset.reflect === "bottom" ? ' data-reflect="bottom"' : "") : "") + ">" +
    (HOME
      ? HOME_CTA.replace("hc-homeCta", "hc-homeCta hc-homeCtaTop").replace(' id="hc-wish-title"', "") + '<div class="hc-stage" aria-hidden="true"></div>'
      : '<section class="hc-stage" aria-label="Happy Holidays from the Embassy of the Free Mind">' +
        '<h1 class="hc-srOnly">Happy Holidays from the Embassy of the Free Mind</h1>' +
        '<div class="hc-pop"><article class="hc-letter"><div class="hc-text hc-flow">' + LETTER + "</div>" + panels +
        "</article></div></section>") +
    '<section class="hc-wishes" aria-labelledby="hc-wish-title">' +
    '<canvas class="hc-reflection" aria-hidden="true"></canvas>' +
    (HOME
      ? HOME_CTA
      : '<div class="hc-wishForm" id="leave-a-message"><h2 id="hc-wish-title" class="hc-wishTitle">Leave a holiday message</h2>' +
        '<p class="hc-wishIntro">Feel free to leave a holiday message, and we’ll hang it on the tree!</p>' +
        '<div class="hc-formSlot"></div></div>') +
    '<div class="hc-treeCol"><div class="hc-tree" style="aspect-ratio:' + TREE_W + " / " + TREE_H + ";--tree-ar:" + TREE_W / TREE_H + '">' +
    '<img alt="" class="hc-treeImg" draggable="false" decoding="async">' +
    '<ul class="hc-lights" aria-label="Messages on the tree"></ul>' +
    '<p class="hc-treeCount" hidden>Click a bauble to read its message</p></div>' +
    '' +
    "</div></section>" +
    '<div class="hc-airLayer hc-airFront" aria-hidden="true"></div>' +
    "</div>";

  var wrap = root.querySelector(".hc-wrap");

  // On the homepage the card sits further down: its images and messages are
  // fetched only when it comes near the screen.
  function whenNear(fn) {
    if (!HOME || !window.IntersectionObserver) return fn();
    var io = new IntersectionObserver(function (e) {
      if (!e[0].isIntersecting) return;
      io.disconnect();
      fn();
    }, { rootMargin: "800px 0px" });
    io.observe(root);
  }

  // ---- loading: the street fades in once it has arrived; the letter waits
  // (every animation held) until the street, paper, letterhead and font are
  // in, at most 3 s, so it never opens blank. ----
  whenNear(function () {
    function load(src) {
      return new Promise(function (done) {
        var i = new Image();
        i.onload = i.onerror = function () { done(); };
        i.src = src;
      });
    }
    function go() {
      wrap.setAttribute("data-street", "");
      wrap.setAttribute("data-loaded", "");
      // The tree is further down: fetch it only once the opening has what it needs.
      var tree = wrap.querySelector(".hc-treeImg");
      if (!tree.src) tree.src = IMG.tree;
    }
    var t = setTimeout(go, 3000);
    var street = load(IMG.street).then(function () { wrap.setAttribute("data-street", ""); });
    var fonts = document.fonts && document.fonts.load ? document.fonts.load('500 20px "Cormorant Garamond"').catch(function () {}) : Promise.resolve();
    Promise.all(HOME ? [street, fonts] : [street, load(IMG.paper), load(IMG.sun), load(IMG.wordmark), fonts]).then(function () { clearTimeout(t); go(); });
  });

  // ---- the wishes form ----
  var slot = root.querySelector(".hc-formSlot");
  var mine = null;
  function showForm(message) {
    slot.innerHTML =
      '<form novalidate>' +
      '<label class="hc-wishField"><span>Your message</span><textarea rows="3" maxlength="' + MAX_WISH + '" required></textarea><small aria-live="polite">' + MAX_WISH + "</small></label>" +
      '<label class="hc-wishField"><span>Your name <em>(optional)</em></span><input type="text" maxlength="' + MAX_FROM + '" autocomplete="name"></label>' +
      '<label class="hc-wishCheck"><input type="checkbox"><span>Keep my message private<small>Only the Embassy will read it. It won\u2019t hang on the tree.</small></span></label>' +
      '<label class="hc-honeypot" aria-hidden="true">Website<input type="text" tabindex="-1" autocomplete="off"></label>' +
      (message ? '<p class="hc-wishError" role="alert">' + esc(message) + "</p>" : "") +
      '<button type="submit" class="hc-wishSend">Send your message</button></form>';
    var form = slot.querySelector("form");
    var ta = form.querySelector("textarea");
    var inputs = form.querySelectorAll("input[type=text]");
    var priv = form.querySelector("input[type=checkbox]");
    var btn = form.querySelector("button");
    var count = form.querySelector("small");
    ta.addEventListener("input", function () {
      count.textContent = MAX_WISH - ta.value.length;
      var err = form.querySelector(".hc-wishError");
      if (err) err.remove();
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = ta.value.trim();
      // The button is always there to press; an empty message gets a word, not a dead button.
      if (text.length < 2) {
        if (!form.querySelector(".hc-wishError")) {
          var err = document.createElement("p");
          err.className = "hc-wishError";
          err.setAttribute("role", "alert");
          err.textContent = "Write your message first.";
          form.insertBefore(err, btn);
        }
        ta.focus();
        return;
      }
      btn.disabled = true;
      btn.textContent = "Sending…";
      var api = root.dataset.api;
      if (!api) return showForm("Messages can't be sent yet. Please try again later.");
      fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text, from: inputs[0].value.trim(), website: inputs[1].value, private: priv.checked }),
      })
        .then(function (r) {
          return r.json().catch(function () {
            return {};
          }).then(function (d) {
            if (!r.ok) throw new Error(d.error || "Your message couldn't be sent. Please try again.");
          });
        })
        .then(function () {
          // Nothing appears on the tree yet: a message hangs there only once
          // the Embassy has published it.
          showDone(priv.checked);
        })
        .catch(function (err) {
          showForm(err.message || "Your message couldn't be sent. Please try again.");
          slot.querySelector("textarea").value = text;
          slot.querySelector("textarea").dispatchEvent(new Event("input"));
        });
    });
  }
  function showDone(isPrivate) {
    slot.innerHTML =
      '<div class="hc-wishDone" role="status"><p>Thank you. Your message is on its way to the Embassy.</p>' +
      '<button type="button" class="hc-wishGhost">Write another</button></div>';
    slot.querySelector("button").addEventListener("click", function () {
      showForm();
    });
  }
  if (slot) showForm();
  // From the homepage link: the form is drawn by this script, so the browser
  // cannot jump to it on its own.
  if (location.hash === "#leave-a-message" && slot) {
    setTimeout(function () {
      root.querySelector("#leave-a-message").scrollIntoView({ behavior: "smooth", block: "center" });
    }, 300);
  }

  // ---- the tree: published wishes from the Collection List ----
  function readWishes(doc) {
    return [].slice.call(doc.querySelectorAll("[data-hc-wish]"))
    .map(function (n, k) {
      // Slugs made by the wishes API start with the time the wish came in
      // (wish-<time>), so sorting by them hangs the oldest first and a new
      // wish never moves the others. Wishes added by hand go after them.
      var key = n.getAttribute("data-hc-key") || "";
      return {
        id: "w" + k,
        sort: /^wish-/.test(key) ? "0" + key : "1" + String(1e6 + k),
        text: (n.getAttribute("data-hc-wish") || "").trim(),
        from: (n.getAttribute("data-hc-from") || "").trim(),
      };
    })
    .filter(function (w) {
      return w.text;
    })
    .sort(function (a, b) {
      return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0;
    });
  }
  var wishes = readWishes(document);

  // Where the lights go: the first in the middle of the crown, then each next
  // one as far as it can be from all the lights already hung, so the tree
  // fills evenly whatever the number, and a new wish never moves the others.
  var order = (function () {
    var ar = TREE_H / TREE_W;
    var d2 = function (a, b) {
      var dx = a[0] - b[0];
      var dy = (a[1] - b[1]) * ar;
      return dx * dx + dy * dy;
    };
    var left = SPOTS.slice();
    var first = 0;
    left.forEach(function (p, k) {
      if (d2(p, [0.5, 0.32]) < d2(left[first], [0.5, 0.32])) first = k;
    });
    var out = [left.splice(first, 1)[0]];
    var near = left.map(function (p) {
      return d2(p, out[0]);
    });
    while (left.length) {
      var best = 0;
      for (var k = 1; k < left.length; k++) if (near[k] > near[best]) best = k;
      var p = left.splice(best, 1)[0];
      near.splice(best, 1);
      out.push(p);
      for (var j = 0; j < left.length; j++) near[j] = Math.min(near[j], d2(left[j], p));
    }
    return out;
  })();

  var tree = root.querySelector(".hc-tree");
  var list = root.querySelector(".hc-lights");
  var openKey = null;
  function drawLights() {
    var shown = wishes.slice(0, order.length - 1);
    var lights = shown.map(function (w, k) {
      return { key: w.id, spot: order[k], text: w.text, from: w.from, mine: false };
    });
    if (mine) lights.push({ key: "mine", spot: order[shown.length], text: mine, from: "", mine: true });
    list.innerHTML = "";
    root.querySelector(".hc-treeCount").hidden = !lights.length;
    lights.forEach(function (l, k) {
      var li = el("li", "hc-light");
      li.dataset.tone = String(k % 3);
      li.style.left = l.spot[0] * 100 + "%";
      li.style.top = l.spot[1] * 100 + "%";
      li.style.setProperty("--tw", 2.4 + ((k * 7) % 11) * 0.37 + "s");
      li.style.setProperty("--tw-delay", -((k * 13) % 17) * 0.29 + "s");
      if (l.mine) li.dataset.mine = "";
      // Baubles near the top open their message below, so it stays in view.
      if (l.spot[1] < 0.3) li.dataset.below = "";
      if (l.spot[0] > 0.62) li.dataset.side = "left";
      else if (l.spot[0] < 0.38) li.dataset.side = "right";
      var isOpen = openKey === l.key;
      if (isOpen) li.dataset.open = "";
      var b = el("button", "", {
        type: "button",
        "aria-expanded": String(isOpen),
        "aria-label": l.mine ? "Your message, waiting to be read: " + l.text : l.text + (l.from ? ", from " + l.from : ""),
      });
      b.addEventListener("click", function () {
        openKey = isOpen ? null : l.key;
        drawLights();
      });
      li.append(b);
      if (isOpen) {
        var tag = el("div", "hc-tag", { role: "note" });
        tag.innerHTML = "<p>" + esc(l.text) + "</p>" + (l.mine ? "<small>Your message, waiting to be read</small>" : l.from ? "<small>" + esc(l.from) + "</small>" : "");
        li.append(tag);
      }
      list.append(li);
    });
  }
  drawLights();
  // The homepage has no Collection List of its own: it reads the published
  // messages from the card page.
  if (HOME && !wishes.length) {
    whenNear(function () {
      fetch(HREF, { credentials: "same-origin" })
        .then(function (r) { return r.text(); })
        .then(function (html) {
          wishes = readWishes(new DOMParser().parseFromString(html, "text/html"));
          drawLights();
        })
        .catch(function () {});
    });
  }
  // A tap outside the tree closes an open wish.
  window.addEventListener("pointerdown", function (e) {
    if (openKey && !tree.contains(e.target)) {
      openKey = null;
      drawLights();
    }
  });

  // ---- the air: glitter, bokeh and soft light, over the whole card ----
  (function air() {
    var layer = root.querySelector(".hc-airLayer");
    var last = 0;
    var tiles = [];
    var SLOPE = Math.tan((22 * Math.PI) / 180);
    var motes = [];
    function breeze(x, y, t) {
      return [
        Math.sin(y * 0.0045 + t * 0.00021) * 0.3 + Math.sin((x + y) * 0.0021 - t * 0.00013) * 0.18,
        Math.cos(x * 0.0038 - t * 0.00017) * 0.22 + Math.sin((x - y) * 0.0027 + t * 0.00011) * 0.12 - 0.04,
      ];
    }
    function newMote(w, h) {
      var z = Math.random();
      var y = Math.random() * h;
      var g = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
      return {
        x: Math.random() < 0.2 ? w * (0.36 + g * 0.075) + y * SLOPE : Math.random() * w,
        y: y,
        z: z,
        vx: (Math.random() - 0.5) * 0.08,
        vy: 0.05 + z * 0.18,
        ph: Math.random() * 6.28,
        tw: 0.02 + Math.random() * 0.06,
        soft: Math.random() < 0.12,
        age: 0,
      };
    }
    // The specks belong to the page, so the layer is cut into window-high
    // canvases stacked down the page that scroll with it like any other
    // content (no catching up with the scroll, so no jitter on phones). Only
    // the ones in or near view are drawn; the others give their memory back.
    // Motion is timed, so a slow frame never slows it.
    function measureVh() {
      var d = document.createElement("div");
      d.style.cssText = "position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none";
      document.body.append(d);
      var v = d.offsetHeight;
      d.remove();
      return v || window.innerHeight;
    }
    var T = measureVh();
    window.addEventListener("resize", function () {
      T = measureVh();
    });
    function frame(now) {
      requestAnimationFrame(frame);
      var w = layer.clientWidth;
      var h = layer.clientHeight;
      if (!w || !h) return;
      var st = last ? Math.min(3, (now - last) / (1000 / 60)) : 1;
      last = now;
      now = performance.now();
      var target = reduce ? 0 : Math.round(Math.min(4000, (w * h) / 1400));
      var first = motes.length === 0;
      while (motes.length < target) {
        var m0 = newMote(w, h);
        if (first) m0.age = 999;
        motes.push(m0);
      }
      if (motes.length > target + 40) motes.length = target;
      // Move every speck once.
      for (var i = 0; i < motes.length; i++) {
        var m = motes[i];
        m.ph += m.tw * st;
        var b = breeze(m.x, m.y, now);
        var k = 0.4 + m.z * 0.6;
        m.x += (m.vx + b[0] * k * 0.45) * st;
        m.y += (m.vy * 0.8 + Math.min(0, b[1]) * k * 0.3) * st;
        if (m.y > h + 12) m.y -= h + 22;
        else if (m.y < -12) m.y += h + 22;
        if (m.x > w + 12) m.x -= w + 22;
        else if (m.x < -12) m.x += w + 22;
        m.age += st;
      }
      var shafts = [
        { c: 0.36, wd: 0.075, a: 1 },
        { c: 0.6, wd: 0.03, a: 0.55 },
        { c: 0.14, wd: 0.025, a: 0.4 },
      ].map(function (s, k) {
        return { c: s.c + Math.sin(now * 0.00005 + k * 1.7) * 0.025, wd: s.wd, a: s.a * (0.75 + 0.25 * Math.sin(now * 0.0002 + k)) };
      });
      function sunAt(x, y) {
        var u = (x - y * SLOPE) / w;
        var v = 0;
        shafts.forEach(function (s) {
          v += s.a * Math.exp(-Math.pow((u - s.c) / s.wd, 2));
        });
        return Math.min(1, v) * (1 - (y / h) * 0.5);
      }
      var n = Math.ceil(h / T);
      while (tiles.length < n) {
        var c = document.createElement("canvas");
        c.className = "hc-airCanvas";
        layer.append(c);
        tiles.push({ cv: c, ctx: c.getContext("2d"), top: -1, on: false });
      }
      while (tiles.length > n) tiles.pop().cv.remove();
      var y0 = -layer.getBoundingClientRect().top - 200;
      var y1 = y0 + window.innerHeight + 400;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      tiles.forEach(function (t, ti) {
        var top = ti * T;
        var th = Math.min(T, h - top);
        if (t.top !== top || t.th !== th) {
          t.top = top;
          t.th = th;
          t.cv.style.top = top + "px";
          t.cv.style.height = th + "px";
        }
        if (!(top < y1 && top + th > y0)) {
          if (t.on) {
            t.cv.width = 0;
            t.cv.height = 0;
            t.on = false;
          }
          return;
        }
        t.on = true;
        var cv = t.cv;
        var ctx = t.ctx;
        if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(th * dpr)) {
          cv.width = Math.round(w * dpr);
          cv.height = Math.round(th * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, th);
        ctx.translate(0, -top);
        ctx.save();
        shafts.forEach(function (s) {
          var x0 = (s.c - s.wd * 1.8) * w;
          var x1 = (s.c + s.wd * 1.8) * w;
          var g = ctx.createLinearGradient(x0, 0, x1, 0);
          g.addColorStop(0, "rgba(255,236,196,0)");
          g.addColorStop(0.5, "rgba(255,236,196," + 0.06 * s.a + ")");
          g.addColorStop(1, "rgba(255,236,196,0)");
          var tr = ctx.getTransform();
          ctx.setTransform(tr.a, 0, tr.a * SLOPE, tr.d, tr.e, tr.f);
          ctx.fillStyle = g;
          ctx.fillRect(x0, 0, x1 - x0, h);
        });
        ctx.restore();
        ctx.globalCompositeOperation = "lighter";
        for (var i = motes.length - 1; i >= 0; i--) {
          var m = motes[i];
          if (m.y < top - 30 || m.y > top + th + 30) continue;
          var fade = Math.min(1, m.age / 90);
          var s = (Math.sin(m.ph) + 1) / 2;
          var flash = Math.pow(s, 6);
          var lit = sunAt(m.x, m.y);
          if (m.soft) {
            var r = 4 + m.z * 9 + lit * 4;
            var gr = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
            var a = (0.09 + 0.06 * s + 0.3 * lit) * fade;
            gr.addColorStop(0, "rgba(235,240,255," + a + ")");
            gr.addColorStop(0.6, "rgba(235,240,255," + a * 0.6 + ")");
            gr.addColorStop(1, "rgba(235,240,255,0)");
            ctx.fillStyle = gr;
            ctx.beginPath();
            ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          var r2 = 0.35 + m.z * 0.9 + flash * 0.5;
          var a2 = (0.18 + 0.25 * m.z + flash * 0.6) * (0.7 + 0.9 * lit) * fade;
          ctx.fillStyle = "rgba(240,245,255," + a2 + ")";
          ctx.beginPath();
          ctx.arc(m.x, m.y, r2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
      });
    }
    requestAnimationFrame(frame);
  })();

  // ---- the street's reflection in the canal, rippled by a light breeze ----
  (function canal() {
    var cv = root.querySelector(".hc-reflection");
    var box = cv.parentElement;
    var ctx = cv.getContext("2d");
    var IW = 2688;
    var IH = 1215;
    var STRIP = 44 / IH;
    var MAX_H = 420;
    var U0 = 22;
    var img = new Image();
    img.src = IMG.street;
    var flat = null;
    var geo = { cw: 0 };
    // The CSS sizes the street in vh, which stays put while a phone's address
    // bar comes and goes; window.innerHeight does not, so measure a 100vh box.
    function measureVh() {
      var d = document.createElement("div");
      d.style.cssText = "position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none";
      document.body.append(d);
      var v = d.offsetHeight;
      d.remove();
      return v || window.innerHeight;
    }
    var vh100 = measureVh();
    function slope(u, t) {
      var L = Math.log(u) * 30;
      return Math.sin(L - t * 1.1) * 0.55 + Math.sin(L * 1.73 - t * 1.6 + 1.3) * 0.3 + Math.sin(L * 0.53 - t * 0.7 + 4) * 0.15;
    }
    function layout() {
      if (!img.complete || !img.naturalWidth) return false;
      var cw = box.clientWidth;
      var ch = box.clientHeight;
      var dpr = Math.min(1.5, window.devicePixelRatio || 1);
      var w = cw;
      var h = (cw * IH) / IW;
      var x = 0;
      var wall = 0;
      if (window.innerWidth >= 1200) {
        // Desktop: same size and place as the street above (see the CSS).
        var vw = window.innerWidth / 100;
        w = Math.min(150 * vw, Math.max(100 * vw, (vh100 - 116) * 2.49));
        h = (w * IH) / IW;
        x = Math.max(24 * vw - w * 0.47, 100 * vw - w);
        // The quay wall hangs into this section, so the water starts below it.
        wall = HOME ? 0 : (w * 92) / IW;
      } else if (window.innerWidth <= 980) {
        h = Math.min(vh100 * 0.4, window.innerWidth);
        w = (h * IW) / IH;
        x = (cw - w) * 0.47;
      }
      cv.style.top = wall + "px";
      if (geo.cw === cw && geo.ch === ch && geo.w === w && flat) return true;
      geo = { x: x, w: w, h: h, top: -h * STRIP, cw: cw, ch: ch, dpr: dpr };
      var vh = Math.min(ch, h, MAX_H);
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(vh * dpr);
      cv.style.height = vh + "px";
      flat = document.createElement("canvas");
      flat.width = Math.round(w * dpr);
      flat.height = Math.round(h * dpr);
      var f = flat.getContext("2d");
      f.filter = "blur(1.2px)";
      f.translate(0, flat.height);
      f.scale(1, -1);
      f.drawImage(img, 0, 0, flat.width, flat.height);
      return true;
    }
    function draw(now) {
      if (!layout()) return;
      var x = geo.x, w = geo.w, top = geo.top, dpr = geo.dpr, cw = geo.cw;
      var t = now / 1000;
      // A gentler breeze on phones, where the reflection is small.
      var calm = window.innerWidth <= 700 ? 0.6 : 1;
      var H = cv.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, H);
      var step = Math.max(1, Math.round(2 * dpr));
      var segW = 36;
      for (var y = 0; y < H; y += step) {
        var yy = y / dpr;
        var u = yy + U0;
        var L = Math.log(u) * 30;
        var sy = (yy - top + slope(u, t) * 2 * calm * (0.3 + u / 90)) * dpr;
        if (sy < 0 || sy >= flat.height) continue;
        var hamp = 2.6 * calm * (0.15 + u / 160);
        for (var cx = 0; cx < cw; cx += segW) {
          var sdx = hamp * Math.sin(cx * 0.031 + L * 0.8 - t * 1.3) * Math.sin(cx * 0.011 - t * 0.4 + L * 0.3);
          ctx.drawImage(flat, (cx - x) * dpr, sy, (segW + 2) * dpr, step, (cx + sdx) * dpr, y, (segW + 2) * dpr, step);
        }
      }
    }
    var visible = true;
    var last = 0;
    function frame(now) {
      requestAnimationFrame(frame);
      if (!visible || now - last < 30) return;
      last = now;
      draw(now);
    }
    function start() {
      if (!layout()) return;
      if (reduce) draw(0);
      else requestAnimationFrame(frame);
    }
    if (img.complete) start();
    else img.onload = start;
    new IntersectionObserver(function (e) {
      visible = e[0].isIntersecting;
    }).observe(cv);
    // Only a real change of size redraws (scrolling on a phone fires resize too).
    window.addEventListener("resize", function () {
      vh100 = measureVh();
      if (layout() && reduce) draw(0);
    });
  })();
})();
