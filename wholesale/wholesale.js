/* Frites Atelier wholesale.js v1.0.0: flow van de sample box op wholesale-nieuw (kaart, stappen, partners, verborgen velden).
   Bron: wholesale/wholesale.js in WEAREBORING/frites-atelier; world.svg staat ernaast. Leest alleen data-f-*-attributen,
   geen classnamen. Uitleg per hook: docs/code.md in de projectmap. */
(function () {
  // Publieke Mapbox-sleutel (pk., beslissing 11). Leeg: geen geocoding, partners op Order.
  var MAPBOX_TOKEN = '';
  var NAV = 96; // vaste nav, 6em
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
    // Webflow-classes zetten display op de stappen; zonder deze regel werkt het hidden-attribuut daar niet
    var css = document.createElement('style');
    css.textContent = '[data-f-flow] [hidden]{display:none!important}';
    document.head.appendChild(css);

    var section = flow.closest('section') || flow;
    var formA = $('[data-f-form="partner"]', flow);
    var formB = $('[data-f-form="sales"]', flow);
    var noPartner = $('[data-f-no-partner]', flow);
    var steps = $$('[data-f-step]', flow);
    var step2 = $('[data-f-step="2"]', flow);
    var foot = step2 && $('[data-f-back]', step2) && $('[data-f-back]', step2).parentElement;
    var list = $('[data-f-partners]', flow);
    var select = $('[data-f-country-select]', flow);
    var postcode = $('[data-f-postcode]', flow);
    var logo = $('[data-f-mapbox-logo]');
    var orderBox = $('[data-f-sent="partner"] [data-f-order]', flow);
    var state = { step: 1, route: 'partner', country: null, postcode: '', partner: null, busy: false };

    /* 1. Gegevens uit de verborgen CMS-lijsten */
    var countries = $$('[data-f-countries] [data-f-country]').map(function (el) {
      return { name: attr(el, 'data-f-name'), iso: attr(el, 'data-f-iso').toUpperCase(), sales: attr(el, 'data-f-sales-email') };
    }).filter(function (c) { return c.name && c.iso; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    var byIso = {};
    countries.forEach(function (c) { byIso[c.iso] = c; });
    var partners = $$('[data-f-partner]', flow).map(function (el) {
      var ll = attr(el, 'data-f-coords').split(',').map(parseFloat);
      var order = parseFloat(attr(el, 'data-f-order'));
      return {
        el: el, name: attr(el, 'data-f-name'), iso: attr(el, 'data-f-iso').toUpperCase(), city: attr(el, 'data-f-city'),
        coords: ll.length === 2 && !isNaN(ll[0]) && !isNaN(ll[1]) ? ll : null, lead: attr(el, 'data-f-lead-email'),
        url: attr(el, 'data-f-order-url'), order: isNaN(order) ? Infinity : order, km: null
      };
    });
    function count(iso) { return partners.filter(function (p) { return p.iso === iso; }).length; }

    /* 9. Bron: ?source= of ?ref=, anders de utm-parameters samen */
    var q = new URLSearchParams(location.search);
    var source = q.get('source') || q.get('ref') || ['utm_source', 'utm_medium', 'utm_campaign'].filter(function (k) { return q.get(k); })
      .map(function (k) { return k + '=' + q.get(k); }).join('; ');
    setValue(formA, 'source', source);
    setValue(formB, 'source', source);
    if (logo) logo.hidden = !MAPBOX_TOKEN;

    /* 2. Landselect: landen op naam, waarde = naam, ?country=NL kiest vooraf */
    if (select) {
      countries.forEach(function (c) {
        var o = new Option(c.name, c.name);
        o.setAttribute('data-iso', c.iso);
        select.add(o);
      });
      var pre = byIso[(q.get('country') || '').toUpperCase()];
      if (pre) select.value = pre.name;
      select.addEventListener('change', paint);
    }
    function current() {
      var o = select && select.options[select.selectedIndex];
      return (o && byIso[o.getAttribute('data-iso')]) || null;
    }

    /* 3. Kaart: world.svg naast dit script, landen uit de CMS beschikbaar, gekozen land goud, tooltip boven het land */
    var box = $('[data-f-map]', flow), svg = null, tip = null;
    if (box && MAP_URL) {
      fetch(MAP_URL).then(function (r) { return r.ok ? r.text() : ''; }).then(function (text) {
        if (!/^\s*<svg/.test(text)) return; // lukt laden niet: het vlak blijft leeg, de select werkt
        box.innerHTML = text;
        svg = $('svg', box);
        countries.forEach(function (c) { $$('[data-iso="' + c.iso + '"]', svg).forEach(function (el) { el.setAttribute('data-f-available', ''); }); });
        if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
        tip = document.createElement('div');
        tip.setAttribute('aria-hidden', 'true');
        tip.style.cssText = 'position:absolute;left:0;top:0;z-index:2;pointer-events:none;white-space:nowrap;opacity:0;transition:opacity .2s;' +
          'padding:.6em 1.2em;border-radius:999px;background:var(--color--gold-100);color:var(--color--brand);' +
          'font-family:inherit;font-size:.625rem;font-weight:700;line-height:1;letter-spacing:.08em;text-transform:uppercase';
        box.appendChild(tip);
        svg.addEventListener('click', function (e) {
          var el = e.target.closest('[data-f-available]');
          if (!el || !select) return;
          select.value = byIso[el.getAttribute('data-iso')].name;
          paint();
        });
        svg.addEventListener('pointerover', function (e) { showTip(e.target.closest('[data-f-available]') || selected()); });
        svg.addEventListener('pointerleave', function () { showTip(selected()); });
        window.addEventListener('resize', function () { if (state.step === 1) showTip(selected()); });
        paint();
      }).catch(function () {});
    }
    function selected() { return svg && $('[data-f-selected]', svg); }
    function paint() {
      if (!svg) return;
      var c = current(), el = c && $('[data-iso="' + c.iso + '"]', svg);
      $$('[data-f-selected]', svg).forEach(function (s) { s.removeAttribute('data-f-selected'); });
      if (el) el.setAttribute('data-f-selected', '');
      showTip(el);
    }
    function showTip(el) {
      if (!tip) return;
      var m = el && el.getScreenCTM();
      if (!m) { tip.style.opacity = 0; return; }
      var c = byIso[el.getAttribute('data-iso')], n = count(c.iso);
      tip.textContent = c.name + ' · ' + (n ? n + (n === 1 ? ' partner' : ' partners') : 'our sales team');
      // Ankerpunt in svg-coördinaten: data-tip (grootste deel van een land in stukken) of midden boven het land
      var t = attr(el, 'data-tip').split(','), b = t.length === 2 ? null : el.getBBox();
      var p = new DOMPoint(b ? b.x + b.width / 2 : +t[0], b ? b.y : +t[1]).matrixTransform(m);
      var r = box.getBoundingClientRect(), half = tip.offsetWidth / 2;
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
        if (captions[i]) captions[i].el.textContent = (n < active && summary(n)) || captions[i].text;
      });
    }
    function toSection() {
      var l = getLenis();
      if (l && l.scrollTo) l.scrollTo(section, { offset: -NAV, immediate: reduce.matches });
      else window.scrollTo({ top: section.getBoundingClientRect().top + window.pageYOffset - NAV, behavior: reduce.matches ? 'auto' : 'smooth' });
    }
    function show(n, first) {
      state.step = n;
      steps.forEach(function (s) { s.hidden = +s.getAttribute('data-f-step') !== n; });
      var b = n === 2 && state.route === 'sales';
      if (noPartner) noPartner.hidden = !b;
      stepper(n);
      if (n === 1) paint();
      if (first) return;
      toSection();
      var fresh = [$('[data-f-step="' + n + '"]', flow), b && noPartner].filter(Boolean);
      if (window.gsap && !reduce.matches) window.gsap.fromTo(fresh, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', clearProps: 'opacity,transform' });
      // De knop-reveal van de site (ScrollTrigger) rekent met de nieuwe stap
      if (window.ScrollTrigger) window.ScrollTrigger.refresh();
    }

    /* 5 en 6. Next: partners van het land filteren en sorteren (Mapbox alleen met sleutel en logo), of formulier B */
    function geocode(iso, text) {
      if (!MAPBOX_TOKEN || !logo || !text) return Promise.resolve(null);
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
        if (list) list.hidden = !n;
        if (foot) foot.hidden = !n;
        if (!n) {
          setValue(formB, 'country', c.name);
          setValue(formB, 'postcode', state.postcode);
          setValue(formB, 'lead-email', c.sales);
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
      setValue(formA, 'lead-email', p.lead);
      setValue(formA, 'source', source);
      if (orderBox) {
        var a = $('a', orderBox);
        orderBox.hidden = !p.url;
        if (a && p.url) { a.href = p.url; a.target = '_blank'; a.rel = 'noopener'; }
      }
      show(3);
    }

    /* Knoppen zijn links "#" in een div met de hook: luister op de div en houd de standaardactie tegen */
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

    /* 11. Na versturen: Webflow toont [data-f-sent]; stappenbalk op 4, scrollen naar de sectie */
    $$('[data-f-sent]', flow).forEach(function (done) {
      new MutationObserver(function () {
        if (!done.style.display || done.style.display === 'none' || state.step === 4) return;
        steps.forEach(function (s) { s.hidden = true; });
        state.step = 4;
        stepper(4);
        toSection();
      }).observe(done, { attributes: true, attributeFilter: ['style'] });
    });

    /* 12. Klaar */
    show(1, true);
    flow.setAttribute('data-f-ready', '');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
