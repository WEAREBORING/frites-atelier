/* Frites Atelier wholesale.js v1.7.0: flow van de sample box op wholesale-nieuw (kaart, stappen, partners, verborgen velden).
   Bron: wholesale/wholesale.js in WEAREBORING/frites-atelier; world.svg staat ernaast. Leest alleen data-f-*-attributen,
   geen classnamen. Uitleg per hook: docs/code.md in de projectmap. */
(function () {
  // Publieke Mapbox-sleutel (pk., beslissing 11) uit data-mapbox-token op de script-tag in Webflow, zodat hij niet in git staat
  // en zonder release te wisselen is. Leeg: geen geocoding, partners op Order.
  var MAPBOX_TOKEN = (document.currentScript && document.currentScript.getAttribute('data-mapbox-token')) || '';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SCRIPT = document.currentScript && document.currentScript.src;
  var MAP_URL = SCRIPT ? SCRIPT.replace(/[^/?#]*([?#].*)?$/, 'world.svg') : '';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  // shortcut: vaste lijst landnamen met "the", aanvullen als er zo'n land bijkomt
  var THE = /^(Netherlands|United |Czech Republic|Dominican Republic|Philippines|Bahamas|Maldives)/;

  function $(s, root) { return (root || document).querySelector(s); }
  function $$(s, root) { return [].slice.call((root || document).querySelectorAll(s)); }
  function attr(el, name) { return (el.getAttribute(name) || '').trim(); }
  function setText(sel, text, root) { $$(sel, root).forEach(function (el) { el.textContent = text; }); }
  function setValue(form, name, value) { if (form) $$('[data-f-hidden="' + name + '"]', form).forEach(function (i) { i.value = value; }); }
  function the(name) { return (THE.test(name) ? 'the ' : '') + name; }
  // Vaste nav is 6em hoog; plus 24 px lucht boven de stappenbalk
  function navOffset() { return parseFloat(getComputedStyle(document.body).fontSize) * 6 + 24; }
  function getLenis() {
    /* global lenis */
    return (typeof lenis !== 'undefined' && lenis) || window.lenis || null;
  }
  function distance(a, b) { // haversine in km, [lat, lng]
    var r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
    var h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.pow(Math.sin(dLng / 2), 2);
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }

  function init() {
    var flow = $('[data-f-flow]');
    if (!flow) return;
    flow.removeAttribute('data-f-fallback'); // het script kwam toch nog, na de terugval van 4 s in de footer-code
    // Webflow-classes zetten display op de stappen; zonder deze regel werkt het hidden-attribuut daar niet.
    // Geen scroll anchoring: de introtekst verdwijnt boven beeld en Chrome schoof de pagina dan 72 px mee tijdens het scrollen.
    // Geen focusrand op de kop die het script focust (geen knop; de schermlezer leest hem wel voor)
    var css = document.createElement('style');
    // Kaart: lijndikte uit het script (groeit niet mee met de zoom); ingezoomd vervaagt het land aan de randen van het kaartvlak
    var fade = 'linear-gradient(90deg,transparent,#000 5%,#000 95%,transparent),linear-gradient(transparent,#000 8%,#000 92%,transparent)';
    css.textContent = '[data-f-flow] [hidden],[data-f-flow-intro][hidden]{display:none!important}html{overflow-anchor:none}' +
      '[data-f-flow] h3[tabindex="-1"]:focus{outline:none}' +
      '[data-f-map] [data-f-world] path,[data-f-map] [data-f-world] circle{stroke-width:var(--f-stroke,.6px)}' +
      '[data-f-map][data-f-zoomed] svg{-webkit-mask:' + fade + ';-webkit-mask-composite:source-in;mask:' + fade + ';mask-composite:intersect;' +
      'cursor:grab;touch-action:none;-webkit-user-select:none;user-select:none}' + // ingezoomd: slepen, ook met een vinger
      '[data-f-map][data-f-dragging] [data-f-world],[data-f-map][data-f-dragging] [data-f-world] *{cursor:grabbing}';
    document.head.appendChild(css);
    // Knoppen in de flow zonder de inschuif-animatie van de site ([data-element-fade-reveal] zit vast in het component button light;
    // die code in de site-footer draait vóór dit script en zet ze op y 100% en opacity 0 tot ze in beeld scrollen)
    var reveals = $$('[data-element-fade-reveal]', flow);
    if (reveals.length && window.gsap) { window.gsap.killTweensOf(reveals); window.gsap.set(reveals, { y: 0, opacity: 1 }); }

    var section = flow.closest('section') || flow;
    var bar = $('[data-f-stepper]') || section;
    var intro = $('[data-f-flow-intro]');
    var legend = $('[data-f-legend]', flow);
    var formA = $('[data-f-form="partner"]', flow);
    var formB = $('[data-f-form="sales"]', flow);
    var noPartner = $('[data-f-no-partner]', flow);
    var steps = $$('[data-f-step]', flow);
    var step2 = $('[data-f-step="2"]', flow);
    var foot = step2 && $('[data-f-back]', step2) && $('[data-f-back]', step2).parentElement;
    var list = $('[data-f-partners]', flow);
    var select = $('[data-f-country-select]', flow);
    var postcode = $('[data-f-postcode]', flow);
    var orderBox = $('[data-f-sent="partner"] [data-f-order]', flow);
    var state = { step: 1, route: 'partner', country: null, postcode: '', partner: null, busy: false };

    /* 1. Gegevens uit de verborgen CMS-lijsten */
    var countries = $$('[data-f-countries] [data-f-country]').map(function (el) {
      return { name: attr(el, 'data-f-name'), iso: attr(el, 'data-f-iso').toUpperCase() };
    }).filter(function (c) { return c.name && c.iso; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    var byIso = {};
    countries.forEach(function (c) { byIso[c.iso] = c; });
    var partners = $$('[data-f-partner]', flow).map(function (el) {
      var ll = attr(el, 'data-f-coords').split(',').map(parseFloat);
      var order = parseFloat(attr(el, 'data-f-order'));
      return {
        el: el, name: attr(el, 'data-f-name'), iso: attr(el, 'data-f-iso').toUpperCase(), city: attr(el, 'data-f-city'),
        coords: ll.length === 2 && !isNaN(ll[0]) && !isNaN(ll[1]) ? ll : null, slug: attr(el, 'data-f-slug'),
        url: attr(el, 'data-f-order-url'), order: isNaN(order) ? Infinity : order, km: null
      };
    });
    function count(iso) { return partners.filter(function (p) { return p.iso === iso; }).length; }
    // Legenda: aantal landen uit de CMS ("country" bij 1; het woord staat in het element erna)
    $$('[data-f-country-count]', flow).forEach(function (el) {
      el.textContent = countries.length;
      var word = el.nextSibling;
      if (countries.length === 1 && word) word.textContent = word.textContent.replace('countries', 'country');
    });

    /* 9. Bron: ?source= of ?ref=, anders de utm-parameters samen */
    var q = new URLSearchParams(location.search);
    var source = q.get('source') || q.get('ref') || ['utm_source', 'utm_medium', 'utm_campaign'].filter(function (k) { return q.get(k); })
      .map(function (k) { return k + '=' + q.get(k); }).join('; ');
    setValue(formA, 'source', source);
    setValue(formB, 'source', source);

    /* 2. Landselect: landen op naam, waarde = naam, ?country=NL kiest vooraf */
    if (select) {
      countries.forEach(function (c) {
        var o = new Option(c.name, c.name);
        o.setAttribute('data-iso', c.iso);
        select.add(o);
      });
      var pre = byIso[(q.get('country') || '').toUpperCase()];
      if (pre) select.value = pre.name;
      select.addEventListener('change', function () { paint(); });
    }
    function current() {
      var o = select && select.options[select.selectedIndex];
      return (o && byIso[o.getAttribute('data-iso')]) || null;
    }

    /* 3. Kaart: world.svg naast dit script, landen uit de CMS beschikbaar, gekozen land goud, tooltip boven het land,
       inzoomen op het gekozen land zodat de buren groot genoeg zijn om aan te klikken */
    var MAX_IN = 40; // smalste uitsnede in svg-eenheden (maximaal inzoomen met wiel of knijpen)
    var box = $('[data-f-map]', flow), svg = null, tip = null, shown = null, out = null, dots = [], world = null, view = null, target = null, anim = 0;
    if (box && MAP_URL) {
      fetch(MAP_URL).then(function (r) { return r.ok ? r.text() : ''; }).then(function (text) {
        if (!/^\s*<svg/.test(text)) return noMap();
        box.innerHTML = text;
        svg = $('svg', box);
        view = world = attr(svg, 'viewBox').split(/[\s,]+/).map(Number);
        countries.forEach(function (c) {
          var els = $$('[data-iso="' + c.iso + '"]', svg);
          els.forEach(function (el) { el.setAttribute('data-f-available', ''); });
          // Klein land (kleiner dan 16 x 16): onzichtbaar rondje erbovenop als groter raakvlak voor klik en hover
          var b = els[0] && els[0].getBBox();
          if (!b || b.width >= 16 || b.height >= 16) return;
          var hit = document.createElementNS(SVG_NS, 'circle');
          [['cx', b.x + b.width / 2], ['cy', b.y + b.height / 2], ['r', 10], ['data-iso', c.iso], ['data-f-available', ''], ['style', 'fill:transparent;stroke:none']]
            .forEach(function (a) { hit.setAttribute(a[0], a[1]); });
          svg.appendChild(hit);
        });
        if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
        tip = document.createElement('div');
        tip.setAttribute('aria-hidden', 'true');
        tip.style.cssText = 'position:absolute;left:0;top:0;z-index:2;pointer-events:none;white-space:nowrap;opacity:0;transition:opacity .2s;' +
          'padding:.6em 1.2em;border-radius:999px;background:var(--color--gold-100);color:var(--color--brand);' +
          'font-family:inherit;font-size:.625rem;font-weight:700;line-height:1;letter-spacing:.08em;text-transform:uppercase';
        box.appendChild(tip);
        dots = $$('circle', svg).map(function (c) { return [c, +c.getAttribute('r')]; });
        // Uitzoomknop rechtsonder (de tooltip staat boven het land): alleen zichtbaar als de kaart ingezoomd is (outline-knop, typografie van de tooltip)
        out = document.createElement('button');
        out.type = 'button';
        out.hidden = true;
        out.textContent = 'Zoom out';
        out.style.cssText = 'position:absolute;right:0;bottom:0;z-index:3;cursor:pointer;padding:1em 1.6em;border:1px solid rgba(250,243,228,.2);' +
          'border-radius:999px;background:var(--color--brand);color:var(--color--neutral-100);' +
          'font-family:inherit;font-size:.625rem;font-weight:700;line-height:1;letter-spacing:.08em;text-transform:uppercase';
        out.addEventListener('click', function () {
          zoomTo(null);
          if (select) select.focus({ preventScroll: true }); // de knop verdwijnt; focus niet naar de body
        });
        box.appendChild(out);
        // Ingezoomd slepen (muis, pen, één vinger): pas na 5 px, en een sleep kiest geen land
        var drag = null, dragged = false, pinch = null;
        svg.addEventListener('pointerdown', function (e) {
          dragged = false;
          if (out.hidden || e.button || pinch) return;
          drag = { id: e.pointerId, x: e.clientX, y: e.clientY, v: view, k: view[2] / svg.getBoundingClientRect().width };
        });
        svg.addEventListener('pointermove', function (e) {
          if (!drag || pinch || e.pointerId !== drag.id) return;
          var dx = e.clientX - drag.x, dy = e.clientY - drag.y, v = drag.v;
          if (!dragged && Math.abs(dx) + Math.abs(dy) < 5) return;
          if (!dragged) {
            dragged = true;
            svg.setPointerCapture(e.pointerId);
            box.setAttribute('data-f-dragging', '');
          }
          place([v[0] - dx * drag.k, v[1] - dy * drag.k, v[2], v[3]]);
        });
        ['pointerup', 'pointercancel'].forEach(function (t) {
          svg.addEventListener(t, function () { drag = null; box.removeAttribute('data-f-dragging'); });
        });
        // Gewoon scrollen scrolt de pagina (je wilt er vaak gewoon langs); zoomen met ⌘ of Ctrl + scroll, of knijpen op een
        // trackpad (komt als wiel met ctrl). Zonder toets kort een uitleg midden op de kaart.
        var hint = document.createElement('div'), hintT = 0;
        hint.setAttribute('aria-hidden', 'true');
        hint.textContent = 'Hold ' + (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl') + ' and scroll to zoom';
        hint.style.cssText = 'position:absolute;left:50%;top:50%;z-index:3;transform:translate(-50%,-50%);pointer-events:none;white-space:nowrap;' +
          'opacity:0;transition:opacity .3s;padding:1em 1.6em;border:1px solid rgba(250,243,228,.2);border-radius:999px;' +
          'background:var(--color--brand);color:var(--color--neutral-100);' +
          'font-family:inherit;font-size:.625rem;font-weight:700;line-height:1;letter-spacing:.08em;text-transform:uppercase';
        box.appendChild(hint);
        svg.addEventListener('wheel', function (e) {
          var d = e.deltaY * (e.deltaMode ? 16 : 1);
          if (!d) return;
          if (!e.ctrlKey && !e.metaKey) {
            hint.style.opacity = 1;
            clearTimeout(hintT);
            hintT = setTimeout(function () { hint.style.opacity = 0; }, 1200);
            return;
          }
          // Kleine stappen (trackpad) sneller dan wielklikken (ongeveer 100 per klik: 1,2 keer)
          var w = Math.min(world[2], Math.max(MAX_IN, view[2] * Math.exp(d * (Math.abs(d) < 40 ? 0.01 : 0.002))));
          e.preventDefault(); // ook op de grens: met ctrl zoomt de browser anders de hele pagina
          e.stopPropagation(); // niet naar Lenis op window
          if (Math.abs(w - view[2]) >= 0.01) zoomAround(svgPoint(e.clientX, e.clientY), e.clientX, e.clientY, w);
        }, { passive: false });
        // Knijpen met twee vingers: zoomen rond het midden tussen de vingers, en meeschuiven met dat midden
        function two(e) {
          var a = e.touches[0], b = e.touches[1];
          return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
        }
        svg.addEventListener('touchstart', function (e) {
          // Beide vingers op de kaart (targetTouches telt alleen vingers op hetzelfde land)
          if (e.touches.length !== 2 || ![].every.call(e.touches, function (t) { return svg.contains(t.target); })) return;
          var m = two(e);
          pinch = { d: m.d, w: view[2], p: svgPoint(m.x, m.y) };
          drag = null;
          dragged = true; // na het knijpen geen klik op een land
          box.removeAttribute('data-f-dragging');
        }, { passive: true });
        svg.addEventListener('touchmove', function (e) {
          if (!pinch || e.touches.length !== 2) return;
          if (!e.cancelable) { pinch = null; return; } // de browser scrolt of zoomt al zelf
          e.preventDefault();
          var m = two(e);
          zoomAround(pinch.p, m.x, m.y, Math.min(world[2], Math.max(MAX_IN, pinch.w * pinch.d / m.d)));
        }, { passive: false });
        svg.addEventListener('touchend', function (e) { if (e.touches.length < 2) pinch = null; });
        svg.addEventListener('touchcancel', function () { pinch = null; });
        svg.addEventListener('gesturestart', function (e) { e.preventDefault(); }); // Safari: de pagina zoomt niet mee
        svg.addEventListener('click', function (e) {
          var el = e.target.closest('[data-f-available]');
          if (dragged || !el || !select) return;
          select.value = byIso[el.getAttribute('data-iso')].name;
          paint();
        });
        svg.addEventListener('pointerover', function (e) { showTip(e.target.closest('[data-f-available]') || selected()); });
        svg.addEventListener('pointerleave', function () { showTip(selected()); });
        // Alleen bij een andere breedte opnieuw uitsnijden: op mobiel geeft de adresbalk ook resize, en dan blijft je eigen uitsnede staan
        var boxW = box.getBoundingClientRect().width;
        window.addEventListener('resize', function () {
          var w = box.getBoundingClientRect().width;
          if (state.step !== 1 || w === boxW) return;
          boxW = w;
          zoomTo(target, true);
        });
        paint(true);
      }).catch(noMap);
    }
    // Land in stukken (data-tip): alleen het grootste stuk, anders zoomt Frankrijk ook naar Frans-Guyana
    function mainBox(el) {
      if (!el.hasAttribute('data-tip')) return el.getBBox();
      var tmp = document.createElementNS(SVG_NS, 'path'), best = null;
      svg.appendChild(tmp);
      attr(el, 'd').split(/(?=M)/).forEach(function (d) {
        tmp.setAttribute('d', d);
        var b = tmp.getBBox();
        if (!best || b.width * b.height > best.width * best.height) best = { x: b.x, y: b.y, width: b.width, height: b.height };
      });
      svg.removeChild(tmp);
      return best;
    }
    // Uitsnede (viewBox) rond een land: het land ongeveer 1/12 van de kaartbreedte (minstens 40 px), met minstens 2,5 keer
    // zijn eigen maat eromheen, binnen de wereld. Geen land of geen kaartvlak: de hele wereld.
    function frame(el) {
      var r = svg.getBoundingClientRect();
      if (!el || !r.width || !r.height) return world;
      var b = mainBox(el), a = r.width / r.height;
      var w = Math.min(world[2], Math.max(MAX_IN, r.width * Math.max(b.width, b.height) / Math.max(40, r.width / 12), b.width * 2.5, b.height * 2.5 * a));
      var h = w / a, x = b.x + b.width / 2 - w / 2, y = b.y + b.height / 2 - h / 2;
      return fit([x, y, w, h]);
    }
    // Uitsnede binnen de wereld; is hij hoger dan de wereld, dan verticaal in het midden
    function fit(v) {
      return [Math.min(Math.max(v[0], world[0]), world[0] + world[2] - v[2]),
        v[3] > world[3] ? world[1] + (world[3] - v[3]) / 2 : Math.min(Math.max(v[1], world[1]), world[1] + world[3] - v[3]), v[2], v[3]];
    }
    // Uitsnede van slepen, wiel en knijpen: binnen de wereld, helemaal uitgezoomd is de hele wereld (knop en masker weg)
    function place(v) {
      var z = v[2] < world[2] - 0.01;
      cancelAnimationFrame(anim);
      setView(z ? fit(v) : world);
      out.hidden = !z;
      if (z) box.setAttribute('data-f-zoomed', '');
      else box.removeAttribute('data-f-zoomed');
    }
    function svgPoint(x, y) { return new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse()); }
    // Uitsnede met breedte w waarin svg-punt p onder schermpunt (x, y) ligt
    function zoomAround(p, x, y, w) {
      var r = svg.getBoundingClientRect(), t = w / r.width;
      place([p.x - (x - r.left) * t, p.y - (y - r.top) * t, w, r.height * t]);
    }
    function setView(v) {
      view = v;
      svg.setAttribute('viewBox', v.join(' '));
      // Lijnen groeien mee tot 1 px op het scherm; rondjes (kleine landen, raakvlakken) blijven even groot op het scherm
      var px = svg.getBoundingClientRect().width, k = px / v[2];
      svg.style.setProperty('--f-stroke', Math.max(0.6 * px / world[2], Math.min(1, 0.6 * k)) / k + 'px');
      dots.forEach(function (d) { d[0].setAttribute('r', d[1] * v[2] / world[2]); });
      showTip(shown);
    }
    function zoomTo(el, now) {
      if (!svg) return;
      var from = view, to = frame(el), t0 = performance.now(), zoomed = to.join() !== world.join(); // een heel groot land past niet ingezoomd
      target = el;
      cancelAnimationFrame(anim);
      if (out) out.hidden = !zoomed;
      if (zoomed) box.setAttribute('data-f-zoomed', '');
      function end() { if (!zoomed) box.removeAttribute('data-f-zoomed'); }
      if (now || reduce.matches || to.join() === from.join()) { setView(to); end(); return; }
      (function step() {
        var t = Math.min((performance.now() - t0) / 900, 1), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2;
        // Breedte geometrisch (de zoom voelt overal even snel), positie mee, zodat er rond één vast punt gezoomd wordt
        var w = from[2] * Math.pow(to[2] / from[2], e), p = from[2] === to[2] ? e : (from[2] - w) / (from[2] - to[2]);
        setView(from.map(function (a, i) { return a + (to[i] - a) * p; }));
        if (t < 1) anim = requestAnimationFrame(step);
        else end();
      })();
    }
    // Kaart laadt niet: kaartvlak en legenda weg, de select werkt gewoon
    function noMap() { box.hidden = true; if (legend) legend.hidden = true; }
    function selected() { return svg && $('[data-f-selected]', svg); }
    function paint(now) {
      if (!svg) return;
      var c = current(), el = c && $('[data-iso="' + c.iso + '"]', svg);
      $$('[data-f-selected]', svg).forEach(function (s) { s.removeAttribute('data-f-selected'); });
      if (el) el.setAttribute('data-f-selected', '');
      showTip(el);
      zoomTo(el, now);
    }
    function showTip(el) {
      shown = el;
      if (!tip) return;
      var m = el && el.getScreenCTM();
      if (!m) { tip.style.opacity = 0; return; }
      var c = byIso[el.getAttribute('data-iso')], n = count(c.iso);
      tip.textContent = c.name + ' · ' + (n ? n + (n === 1 ? ' partner' : ' partners') : 'our sales team');
      // Ankerpunt in svg-coördinaten: data-tip (grootste deel van een land in stukken) of midden boven het land
      var t = attr(el, 'data-tip').split(','), b = t.length === 2 ? null : el.getBBox();
      var p = new DOMPoint(b ? b.x + b.width / 2 : +t[0], b ? b.y : +t[1]).matrixTransform(m);
      var r = box.getBoundingClientRect(), half = tip.offsetWidth / 2;
      // Land buiten beeld gesleept: geen tooltip
      if (p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom) { tip.style.opacity = 0; return; }
      tip.style.transform = 'translate(' + (Math.min(Math.max(p.x - r.left, half), r.width - half) - half) + 'px,' + (p.y - r.top - tip.offsetHeight - 6) + 'px)';
      tip.style.opacity = 1;
    }

    /* 4. Stappen en stappenbalk */
    var items = $$('[data-f-stepper-item]');
    var captions = items.map(function (it) { var c = $('[data-f-caption]', it); return c && { el: c, text: c.textContent }; });
    function summary(n) {
      if (n === 1) return state.country && state.country.name + (state.postcode ? ' · ' + state.postcode : '');
      if (n === 2) return state.partner ? state.partner.name + (state.partner.city ? ', ' + state.partner.city : '') : 'Frites Atelier sales team';
      return 'Details received';
    }
    function stepper(active) {
      items.forEach(function (it, i) {
        var n = +it.getAttribute('data-f-stepper-item');
        it.setAttribute('data-f-state', n < active ? 'done' : n === active ? 'active' : 'todo');
        if (n === active) it.setAttribute('aria-current', 'step');
        else it.removeAttribute('aria-current');
        if (captions[i]) captions[i].el.textContent = (n < active && summary(n)) || captions[i].text;
      });
    }
    // Naar de stappenbalk, net onder de nav (niet naar de sectierand)
    function toTop() {
      // Doel in pixels uit de echte scrollpositie: Lenis kan achterlopen als de pagina net native scrolde
      var l = getLenis(), y = bar.getBoundingClientRect().top + window.pageYOffset - navOffset();
      if (l && l.scrollTo) l.scrollTo(y, { immediate: reduce.matches });
      else window.scrollTo({ top: y, behavior: reduce.matches ? 'auto' : 'smooth' });
    }
    // Focus op de kop van de nieuwe stap, zodat een schermlezer de wissel meldt (Lenis scrolt zelf)
    function focusHead(root) {
      var h = root && $('h3', root);
      if (!h) return;
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
    }
    function show(n, first) {
      state.step = n;
      steps.forEach(function (s) { s.hidden = +s.getAttribute('data-f-step') !== n; });
      var b = n === 2 && state.route === 'sales';
      if (noPartner) noPartner.hidden = !b;
      if (intro) intro.hidden = n > 1;
      stepper(n);
      if (n === 1) paint();
      if (first) return;
      toTop();
      var fresh = [$('[data-f-step="' + n + '"]', flow), b && noPartner].filter(Boolean);
      focusHead(fresh[0]);
      // Dubbelklik: de tweede klik (ongeveer 300 ms) valt niet in de nieuwe stap
      fresh.forEach(function (el) { el.style.pointerEvents = 'none'; });
      setTimeout(function () { fresh.forEach(function (el) { el.style.pointerEvents = ''; }); }, 300);
      if (window.gsap && !reduce.matches) window.gsap.fromTo(fresh, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', clearProps: 'opacity,transform' });
      // De knop-reveal van de site (ScrollTrigger) rekent met de nieuwe stap
      if (window.ScrollTrigger) window.ScrollTrigger.refresh();
    }

    /* 5 en 6. Next: partners van het land filteren en sorteren (Mapbox alleen met sleutel; zonder logo op verzoek van de gebruiker, beslissing 19), of formulier B */
    function geocode(iso, text) {
      if (!MAPBOX_TOKEN || !text) return Promise.resolve(null);
      var url = 'https://api.mapbox.com/search/geocode/v6/forward?q=' + encodeURIComponent(text.replace(/;/g, ' ')) + '&country=' + iso.toLowerCase() +
        '&types=postcode,place&limit=1&permanent=false&access_token=' + MAPBOX_TOKEN; // q mag geen puntkomma bevatten
      return fetch(url, { signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { var f = j && j.features && j.features[0]; return f ? [f.geometry.coordinates[1], f.geometry.coordinates[0]] : null; })
        .catch(function () { return null; });
    }
    function next() {
      if (state.busy || !select) return;
      var c = current();
      if (!c) { select.reportValidity(); return; }
      state.busy = true;
      state.country = c;
      state.postcode = postcode ? postcode.value.trim() : '';
      var mine = partners.filter(function (p) { return p.iso === c.iso; });
      partners.forEach(function (p) { p.el.hidden = p.iso !== c.iso; p.km = null; });
      geocode(c.iso, mine.length ? state.postcode : '').then(function (here) {
        // Niets opslaan: de afstand leeft alleen in deze pagina (beslissing 11)
        mine.forEach(function (p) { p.km = here && p.coords ? Math.round(distance(here, p.coords)) : null; });
        mine.sort(function (a, b) {
          return (a.km === null) - (b.km === null) || (a.km || 0) - (b.km || 0) || a.order - b.order || a.name.localeCompare(b.name);
        });
        mine.forEach(function (p) {
          p.el.parentNode.appendChild(p.el);
          setText('[data-f-distance]', p.km === null ? '' : ' · ' + p.km + ' km', p.el);
        });
        var n = mine.length, near = mine.some(function (p) { return p.km !== null; });
        state.route = n ? 'partner' : 'sales';
        state.partner = null;
        setText('[data-f-selection]', summary(1), flow);
        setText('[data-f-partners-intro]', n
          ? n + (n === 1 ? ' partner' : ' partners') + ' in ' + the(c.name) + (near ? ', nearest first' : '') + '. Choose one and they send you a sample box.'
          : 'We do not have a partner in ' + the(c.name) + ' yet. Our own sales team will help you instead.', flow);
        if (list) list.parentElement.hidden = !n; // de .w-dyn-list om de lijst, anders blijft er een lege plek met gap
        if (foot) foot.hidden = !n;
        if (!n) {
          setValue(formB, 'country', c.name);
          setValue(formB, 'postcode', state.postcode);
          setValue(formB, 'country-code', c.iso); // Make zoekt het salesadres op in de CMS
          setValue(formB, 'source', source);
        }
        state.busy = false;
        show(2);
      });
    }

    /* 7. Partner kiezen: samenvatting, namen, verborgen velden van A, Order directly */
    function choose(p) {
      state.partner = p;
      var km = p.km === null ? '' : ' · ' + p.km + ' km';
      setText('[data-f-summary-field="name"]', p.name, flow);
      setText('[data-f-summary-field="city"]', p.city + km, flow);
      setText('[data-f-partner-name]', p.name, flow);
      setValue(formA, 'partner', p.name);
      setValue(formA, 'partner-id', p.slug); // Make zoekt het lead-adres op in de CMS
      setValue(formA, 'source', source);
      if (orderBox) {
        var a = $('a', orderBox);
        orderBox.hidden = !p.url;
        if (a && p.url) {
          a.href = p.url; a.target = '_blank'; a.rel = 'noopener';
          a.setAttribute('aria-label', 'Order directly from ' + p.name + ' (opens in a new tab)');
        }
      }
      show(3);
    }

    /* Knoppen zijn links "#" in een div met de hook: role button, Spatie en Enter, partnernaam in de kiesknop */
    $$('[data-f-next] a, [data-f-choose] a, [data-f-back] a', flow).forEach(function (a) { a.setAttribute('role', 'button'); });
    partners.forEach(function (p) {
      var a = $('[data-f-choose] a', p.el);
      if (a) a.setAttribute('aria-label', 'Request a sample box from ' + p.name);
    });
    flow.addEventListener('keydown', function (e) {
      var a = (e.key === ' ' || e.key === 'Enter') && e.target.closest && e.target.closest('a[role="button"]');
      if (!a) return;
      e.preventDefault(); // Spatie scrolt anders de pagina
      a.click();
    });
    // Luister op de div en houd de standaardactie tegen
    flow.addEventListener('click', function (e) {
      var t = e.target;
      if (orderBox && orderBox.contains(t)) { if (!state.partner || !state.partner.url) e.preventDefault(); return; }
      var hit = t.closest('[data-f-next], [data-f-choose], [data-f-back]');
      if (!hit) return;
      e.preventDefault();
      if (hit.hasAttribute('data-f-next')) next();
      else if (hit.hasAttribute('data-f-choose')) {
        var p = partners.filter(function (x) { return x.el.contains(hit); })[0];
        if (p) choose(p);
      } else show(state.step === 3 ? 2 : 1); // 8. Terug: 3 naar 2, 2 (en formulier B) naar 1
    });

    /* 10. Niet versturen buiten stap 3: Enter in een veld doet Next, submit vóór webflow.js tegenhouden */
    if (formA) {
      formA.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || state.step === 3 || e.target.tagName !== 'INPUT') return;
        e.preventDefault();
        if (state.step === 1) next();
      });
      formA.addEventListener('submit', function (e) {
        if (state.step === 3) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (state.step === 1) next();
      }, true);
    }

    /* 11. Na versturen: Webflow toont [data-f-sent]; stappenbalk op 4, scrollen naar de stappenbalk */
    $$('[data-f-sent]', flow).forEach(function (done) {
      new MutationObserver(function () {
        if (!done.style.display || done.style.display === 'none' || state.step === 4) return;
        steps.forEach(function (s) { s.hidden = true; });
        state.step = 4;
        if (intro) intro.hidden = true;
        // Route B: geen marge boven het bedankpaneel (CSS - Wholesale)
        if (noPartner && noPartner.contains(done)) noPartner.setAttribute('data-f-state', 'sent');
        stepper(4);
        toTop();
        focusHead(done);
      }).observe(done, { attributes: true, attributeFilter: ['style'] });
    });

    /* 12. Klaar */
    show(1, true);
    flow.setAttribute('data-f-ready', '');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
