/* EMPI Shoes - maqueta zoom + carrito. JS vanilla, sin librerias. */
(function () {
  'use strict';

  /* ---------------------------------------------------------------
     Datos de ejemplo. En el sistema real esto sale de la BD
     (Producto, Talla, Color) y el backend revalida precios al pedir.
     El carrito guarda SOLO id, talla, color y cantidad: nombre y precio
     se leen siempre de esta tabla, nunca del localStorage.
  --------------------------------------------------------------- */
  var WA_NUMBER = '584120000000';        // EJEMPLO. Real: configuracion de la tienda en la BD.
  var STORAGE_KEY = 'empi_carrito_v1';
  var MAX_QTY = 20;                      // tope tecnico por linea (maqueta)
  var IMG = '../../CATALOGO/media/productos/2025/08/';
  var SIZES = ['38', '39', '40', '41', '42', '43'];
  var PRODUCTS = {
    retro: { id: 'retro', brand: 'Adidas', name: 'Retro Runner', price: 78, old: null, img: IMG + '27/retro_1.jpg', colors: ['Azul', 'Blanco', 'Negro'], sizes: SIZES },
    af1: { id: 'af1', brand: 'Nike', name: 'Air Force 1', price: 95, old: null, img: IMG + '23/aire_force_1.jpg', colors: ['Blanco', 'Negro'], sizes: SIZES },
    boost: { id: 'boost', brand: 'Adidas', name: 'Boost 350', price: 120, old: 140, img: IMG + '27/descarga_1.jpg', colors: ['Negro', 'Gris'], sizes: SIZES }
  };

  var A = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  var ICON = {
    minus: '<svg class="icon icon-sm" ' + A + '><path d="M5 12h14"/></svg>',
    plus: '<svg class="icon icon-sm" ' + A + '><path d="M12 5v14M5 12h14"/></svg>',
    trash: '<svg class="icon icon-sm" ' + A + '><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>'
  };

  /* ---------- utilidades ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function round2(n) { return Math.round(n * 100) / 100; }
  function money(n) { n = round2(n); return '$' + (n % 1 === 0 ? String(n) : n.toFixed(2)); }
  function money2(n) { return '$' + round2(n).toFixed(2); }
  function colorClass(name) { return 'c-' + name.toLowerCase(); }
  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  /* ---------- capas (hojas, panel, visor): foco, Escape, fondo ---------- */
  var layers = [];
  var backdrop = $('#backdrop');

  function focusables(root) {
    return $$('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])', root).filter(function (n) {
      return !n.disabled && !n.hidden && n.getClientRects().length > 0 && !n.closest('[hidden]');
    });
  }
  function updateChrome() {
    var anySheet = layers.some(function (l) { return l.el.classList.contains('sheet'); });
    if (backdrop) backdrop.classList.toggle('is-open', anySheet);
    document.body.classList.toggle('sheet-open', layers.length > 0);
  }
  function openLayer(el, trigger, focusEl) {
    if (layers.some(function (l) { return l.el === el; })) return;
    layers.push({ el: el, trigger: trigger });
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
    updateChrome();
    var f = focusEl || focusables(el)[0];
    if (f) f.focus({ preventScroll: true });
  }
  function closeLayer(el) {
    var idx = -1;
    layers.forEach(function (l, i) { if (l.el === el) idx = i; });
    if (idx < 0) return;
    var trigger = layers[idx].trigger;
    layers.splice(idx, 1);
    el.classList.remove('is-open');
    el.setAttribute('aria-hidden', 'true');
    updateChrome();
    if (trigger && document.contains(trigger) && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
  }
  function closeAllSheets() {
    layers.slice().forEach(function (l) { if (l.el.classList.contains('sheet')) closeLayer(l.el); });
  }
  function topLayer() { return layers.length ? layers[layers.length - 1] : null; }

  if (backdrop) backdrop.addEventListener('click', function () {
    var t = topLayer();
    if (t && t.el.classList.contains('sheet')) closeLayer(t.el);
  });

  /* ---------- aviso ---------- */
  var toastEl = $('#toast');
  var toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    $('span', toastEl).textContent = msg;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-show'); }, 2400);
  }

  /* ---------- carrito (localStorage) ---------- */
  var cart = loadCart();

  function validItem(it) {
    return it && typeof it === 'object' && PRODUCTS[it.id] &&
      typeof it.size === 'string' && typeof it.color === 'string' &&
      typeof it.qty === 'number' && it.qty >= 1 && it.qty % 1 === 0;
  }
  function loadCart() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(validItem).map(function (it) {
        return { id: it.id, size: it.size, color: it.color, qty: Math.min(it.qty, MAX_QTY) };
      }) : [];
    } catch (e) { return []; }
  }
  function saveCart() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart)); } catch (e) { /* sin almacenamiento: el carrito vive solo en esta pagina */ }
  }
  function keyOf(it) { return it.id + '|' + it.size + '|' + it.color; }
  function findItem(key) {
    for (var i = 0; i < cart.length; i++) if (keyOf(cart[i]) === key) return cart[i];
    return null;
  }
  function countItems() { return cart.reduce(function (n, it) { return n + it.qty; }, 0); }
  function totalPrice() { return round2(cart.reduce(function (t, it) { return t + PRODUCTS[it.id].price * it.qty; }, 0)); }

  function addToCart(id, size, color, qty) {
    var found = findItem(id + '|' + size + '|' + color);
    if (found) found.qty = Math.min(found.qty + qty, MAX_QTY);
    else cart.push({ id: id, size: size, color: color, qty: Math.min(qty, MAX_QTY) });
    saveCart();
    renderCart(true);
  }
  function setQty(key, qty) {
    var it = findItem(key);
    if (!it) return;
    it.qty = clamp(qty, 1, MAX_QTY);
    saveCart();
    renderCart();
  }
  function removeItem(key) {
    cart = cart.filter(function (it) { return keyOf(it) !== key; });
    saveCart();
    renderCart();
  }

  function buildMessage() {
    var lines = ['Hola EMPI Shoes, quiero hacer este pedido:', ''];
    cart.forEach(function (it, i) {
      var p = PRODUCTS[it.id];
      lines.push((i + 1) + '. ' + p.brand + ' ' + p.name);
      lines.push('   Talla: ' + it.size + ' | Color: ' + it.color + ' | Cantidad: ' + it.qty);
      lines.push('   ' + money2(p.price) + ' c/u = ' + money2(p.price * it.qty));
    });
    lines.push('', 'Total: ' + money2(totalPrice()), '', 'Quedo atento a la confirmación. Gracias.');
    return lines.join('\n');
  }

  var cartEl = $('#sheet-cart');
  var listEl = $('#cart-list');
  var emptyEl = $('#cart-empty');
  var footEl = $('#cart-foot');
  var sendEl = $('#cart-send');
  var badges = $$('#cart-count');

  function renderCart(bump) {
    var n = countItems();
    badges.forEach(function (b) {
      b.textContent = n > 99 ? '99+' : String(n);
      b.classList.toggle('is-empty', n === 0);
      if (bump) {
        b.classList.remove('is-bump');
        void b.offsetWidth;
        b.classList.add('is-bump');
      }
    });
    $$('.js-open-cart').forEach(function (b) {
      b.setAttribute('aria-label', 'Abrir carrito, ' + n + (n === 1 ? ' producto' : ' productos'));
    });
    var titleN = $('#cart-title-n');
    if (titleN) titleN.textContent = n ? '(' + n + ')' : '';
    if (!cartEl) return;

    listEl.textContent = '';
    cart.forEach(function (it) {
      var p = PRODUCTS[it.id];
      var key = keyOf(it);
      var li = make('li', 'cart-item');
      li.setAttribute('data-key', key);

      var img = make('img');
      img.src = p.img; img.alt = ''; img.width = 72; img.height = 72;
      li.appendChild(img);

      var info = make('div', 'ci-info');
      info.appendChild(make('span', 'brand-tag', p.brand));
      info.appendChild(make('span', 'ci-name', p.name));
      var meta = make('span', 'ci-meta');
      meta.appendChild(make('span', null, 'Talla ' + it.size));
      meta.appendChild(make('span', 'dot ' + colorClass(it.color)));
      meta.appendChild(make('span', null, it.color));
      info.appendChild(meta);
      info.appendChild(make('span', 'price', money(p.price) + ' c/u'));
      li.appendChild(info);

      var rm = make('button', 'icon-btn ci-remove');
      rm.type = 'button';
      rm.setAttribute('data-act', 'remove');
      rm.setAttribute('aria-label', 'Quitar ' + p.name + ', talla ' + it.size + ', ' + it.color + ', del carrito');
      rm.innerHTML = ICON.trash;
      li.appendChild(rm);

      var row = make('div', 'ci-row');
      var qty = make('div', 'qty');
      qty.setAttribute('role', 'group');
      qty.setAttribute('aria-label', 'Cantidad de ' + p.name);
      var minus = make('button'); minus.type = 'button'; minus.innerHTML = ICON.minus;
      minus.setAttribute('data-act', 'minus'); minus.setAttribute('aria-label', 'Quitar una unidad'); minus.disabled = it.qty <= 1;
      var out = make('output', null, String(it.qty));
      var plus = make('button'); plus.type = 'button'; plus.innerHTML = ICON.plus;
      plus.setAttribute('data-act', 'plus'); plus.setAttribute('aria-label', 'Agregar una unidad'); plus.disabled = it.qty >= MAX_QTY;
      qty.appendChild(minus); qty.appendChild(out); qty.appendChild(plus);
      row.appendChild(qty);
      row.appendChild(make('span', 'ci-sub', money(p.price * it.qty)));
      li.appendChild(row);

      listEl.appendChild(li);
    });

    var empty = n === 0;
    listEl.hidden = empty;
    emptyEl.hidden = !empty;
    footEl.hidden = empty;
    $('#cart-total').textContent = money(totalPrice());
    if (empty) {
      sendEl.setAttribute('href', '#');
      sendEl.setAttribute('aria-disabled', 'true');
    } else {
      sendEl.removeAttribute('aria-disabled');
      sendEl.setAttribute('href', 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(buildMessage()));
    }
  }

  if (listEl) listEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var li = btn.closest('.cart-item');
    var key = li.getAttribute('data-key');
    var act = btn.getAttribute('data-act');
    var it = findItem(key);
    if (!it) return;
    if (act === 'plus') setQty(key, it.qty + 1);
    else if (act === 'minus') setQty(key, it.qty - 1);
    else if (act === 'remove') removeItem(key);
    // devolver el foco al mismo control tras redibujar
    var again = act === 'remove' ? $('.ci-remove', listEl) : $('.cart-item[data-key="' + key.replace(/"/g, '\\"') + '"] [data-act="' + act + '"]', listEl);
    var fallback = $('.js-close', cartEl);
    var target = (again && !again.disabled) ? again : ($('.cart-item[data-key="' + key.replace(/"/g, '\\"') + '"] [data-act="remove"]', listEl) || fallback);
    if (target) target.focus({ preventScroll: true });
  });

  window.addEventListener('storage', function (e) {
    if (e.key === STORAGE_KEY) { cart = loadCart(); renderCart(); }
  });

  /* ---------- hoja: elegir talla, color y cantidad ---------- */
  var addEl = $('#sheet-add');
  var add = { p: null, color: '', size: '', qty: 1 };

  function refreshAdd() {
    $('#add-color-name').textContent = add.color || 'sin elegir';
    $('#add-size-name').textContent = add.size || 'sin elegir';
    $('#add-qty').textContent = String(add.qty);
    $('#add-minus').disabled = add.qty <= 1;
    $('#add-plus').disabled = add.qty >= MAX_QTY;
    $('#add-submit-text').textContent = 'Agregar al carrito · ' + money(add.p.price * add.qty);
  }
  function showAddError(msg) {
    var er = $('#add-error');
    er.textContent = msg;
    er.hidden = !msg;
  }
  function radioOption(group, name, value, kind) {
    var label = make('label', kind === 'color' ? 'sw-wrap' : 'size');
    var input = make('input', kind === 'color' ? 'sr-only' : 'sr-only');
    input.type = 'radio'; input.name = name; input.value = value;
    label.appendChild(input);
    if (kind === 'color') {
      label.appendChild(make('span', 'sw ' + colorClass(value)));
      label.appendChild(make('span', 'sr-only', value));
    } else {
      label.appendChild(make('span', null, value));
    }
    group.appendChild(label);
    return input;
  }
  function openAdd(id, trigger) {
    var p = PRODUCTS[id];
    if (!p || !addEl) return;
    add = { p: p, color: '', size: '', qty: 1 };
    $('#add-img').src = p.img;
    $('#add-img').alt = p.brand + ' ' + p.name;
    $('#add-brand').textContent = p.brand;
    $('#add-name').textContent = p.name;
    var price = $('#add-price');
    price.textContent = '';
    price.appendChild(make('strong', null, money(p.price)));
    if (p.old) { var s = make('s', null, money(p.old)); s.setAttribute('aria-label', 'Precio anterior'); price.appendChild(s); }

    var cBox = $('#add-colors'); var sBox = $('#add-sizes');
    cBox.textContent = ''; sBox.textContent = '';
    p.colors.forEach(function (c) { radioOption(cBox, 'color', c, 'color'); });
    p.sizes.forEach(function (z) { radioOption(sBox, 'talla', z, 'size'); });
    if (p.colors.length === 1) { add.color = p.colors[0]; $('input', cBox).checked = true; }
    if (p.sizes.length === 1) { add.size = p.sizes[0]; $('input', sBox).checked = true; }
    showAddError('');
    refreshAdd();
    openLayer(addEl, trigger);
  }

  if (addEl) {
    $('#add-colors').addEventListener('change', function (e) { add.color = e.target.value; showAddError(''); refreshAdd(); });
    $('#add-sizes').addEventListener('change', function (e) { add.size = e.target.value; showAddError(''); refreshAdd(); });
    $('#add-minus').addEventListener('click', function () { add.qty = Math.max(1, add.qty - 1); refreshAdd(); });
    $('#add-plus').addEventListener('click', function () { add.qty = Math.min(MAX_QTY, add.qty + 1); refreshAdd(); });
    $('#add-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var missing = [];
      if (!add.color) missing.push('el color');
      if (!add.size) missing.push('la talla');
      if (missing.length) {
        showAddError('Elige ' + missing.join(' y ') + ' para continuar.');
        var first = !add.color ? $('#add-colors input') : $('#add-sizes input');
        if (first) first.focus();
        return;
      }
      var p = add.p;
      addToCart(p.id, add.size, add.color, add.qty);
      var msg = p.name + ', talla ' + add.size + ', ' + add.color + ' agregado al carrito';
      closeLayer(addEl);
      showToast(msg);
    });
  }

  /* ---------- clics globales ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.js-add');
    if (b) { openAdd(b.getAttribute('data-id'), b); return; }
    b = e.target.closest('.js-open-cart');
    if (b && cartEl) { openLayer(cartEl, b); return; }
    b = e.target.closest('.js-close');
    if (b) { var sh = b.closest('.sheet'); if (sh) closeLayer(sh); return; }
    if (e.target.closest('[data-close-layers]')) closeAllSheets();
  });

  /* ---------- galeria del detalle ---------- */
  var gal = $('#gal');
  var galGoTo = null;
  var openViewer = null;

  if (gal) {
    var track = $('#gal-track');
    var slides = $$('.gal-slide', gal);
    var dotsBox = $('#gal-dots');
    var dots = [];
    var galIdx = 0;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    galGoTo = function (i, smooth) {
      i = (i + slides.length) % slides.length;
      track.scrollTo({ left: i * track.clientWidth, behavior: smooth && !reduce ? 'smooth' : 'auto' });
    };
    slides.forEach(function (_, i) {
      var d = make('button', 'gal-dot');
      d.type = 'button';
      d.setAttribute('aria-label', 'Ver foto ' + (i + 1) + ' de ' + slides.length);
      d.addEventListener('click', function () { galGoTo(i, true); });
      dotsBox.appendChild(d);
      dots.push(d);
    });
    function markDots(i) {
      galIdx = i;
      dots.forEach(function (d, k) { d.setAttribute('aria-current', k === i ? 'true' : 'false'); });
    }
    markDots(0);
    var ticking = false;
    track.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        markDots(clamp(Math.round(track.scrollLeft / track.clientWidth), 0, slides.length - 1));
      });
    }, { passive: true });
    $('#gal-prev').addEventListener('click', function () { galGoTo(galIdx - 1, true); });
    $('#gal-next').addEventListener('click', function () { galGoTo(galIdx + 1, true); });
    if (slides.length < 2) { $('#gal-prev').hidden = true; $('#gal-next').hidden = true; dotsBox.hidden = true; }

    /* escritorio: lupa que amplia la zona bajo el cursor */
    var canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    $$('.gal-open', gal).forEach(function (btn, i) {
      if (canHover) {
        btn.addEventListener('pointermove', function (e) {
          if (e.pointerType !== 'mouse') return;
          var r = btn.getBoundingClientRect();
          btn.style.setProperty('--zx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
          btn.style.setProperty('--zy', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
          btn.classList.add('is-lens');
        });
        btn.addEventListener('pointerleave', function () { btn.classList.remove('is-lens'); });
      }
      btn.addEventListener('click', function () { if (openViewer) openViewer(i, btn); });
    });
  }

  /* ---------- visor a pantalla completa: pellizco, doble toque, deslizar ---------- */
  var viewer = $('#viewer');
  if (viewer && gal) {
    var vStage = $('#viewer-stage');
    var vImg = $('#viewer-img');
    var vCount = $('#viewer-count');
    var vClose = $('#viewer-close');
    var MAXZ = 5;       // zoom maximo
    var DBLZ = 2.5;     // zoom del doble toque
    var photos = [];
    var vi = 0;
    var sc = 1, tx = 0, ty = 0;
    var pts = {};
    var g = null;
    var lastTap = null;
    var animT = null;

    var stageRect = function () { return vStage.getBoundingClientRect(); };
    var clampT = function () {
      var r = stageRect();
      var mx = (sc - 1) * r.width / 2;
      var my = (sc - 1) * r.height / 2;
      tx = clamp(tx, -mx, mx);
      ty = clamp(ty, -my, my);
      if (sc <= 1.001) { tx = 0; ty = 0; }
    };
    var apply = function (extraX) {
      vImg.style.transform = 'translate3d(' + (tx + (extraX || 0)) + 'px,' + ty + 'px,0) scale(' + sc + ')';
      vStage.classList.toggle('is-zoomed', sc > 1.001);
    };
    var anim = function () {
      vImg.classList.add('is-anim');
      clearTimeout(animT);
      animT = setTimeout(function () { vImg.classList.remove('is-anim'); }, 300);
    };
    // fx, fy: punto focal relativo al centro del visor
    var zoomAt = function (ns, fx, fy, animate) {
      ns = clamp(ns, 1, MAXZ);
      var k = ns / sc;
      tx = fx - (fx - tx) * k;
      ty = fy - (fy - ty) * k;
      sc = ns;
      clampT();
      if (animate) anim();
      apply();
    };
    var resetZoom = function (animate) {
      sc = 1; tx = 0; ty = 0;
      if (animate) anim();
      apply();
    };
    var show = function (i) {
      vi = (i + photos.length) % photos.length;
      vImg.src = photos[vi].src;
      vImg.alt = photos[vi].alt;
      vCount.textContent = 'Foto ' + (vi + 1) + ' de ' + photos.length;
      resetZoom(false);
    };

    openViewer = function (i, trigger) {
      photos = $$('.gal-open img', gal).map(function (im) { return { src: im.getAttribute('src'), alt: im.alt }; });
      viewer.classList.toggle('has-many', photos.length > 1);
      show(i);
      openLayer(viewer, trigger, vClose);
    };
    var closeViewer = function () {
      if (galGoTo) galGoTo(vi, false);
      closeLayer(viewer);
      pts = {}; g = null;
    };
    vClose.addEventListener('click', closeViewer);
    $('#viewer-prev').addEventListener('click', function () { show(vi - 1); });
    $('#viewer-next').addEventListener('click', function () { show(vi + 1); });
    $('#viewer-in').addEventListener('click', function () { zoomAt(sc * 1.5, 0, 0, true); });
    $('#viewer-out').addEventListener('click', function () { zoomAt(sc / 1.5, 0, 0, true); });
    $('#viewer-reset').addEventListener('click', function () { resetZoom(true); });

    var ids = function () { return Object.keys(pts); };
    var dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
    var beginGesture = function (afterPinch) {
      var k = ids();
      var r = stageRect();
      if (k.length >= 2) {
        var a = pts[k[0]], b = pts[k[1]];
        g = { mode: 'pinch', d0: dist(a, b) || 1, s0: sc, tx0: tx, ty0: ty,
          fx0: (a.x + b.x) / 2 - r.left - r.width / 2, fy0: (a.y + b.y) / 2 - r.top - r.height / 2 };
      } else if (k.length === 1) {
        var p = pts[k[0]];
        g = { mode: 'one', x0: p.x, y0: p.y, tx0: tx, ty0: ty, moved: !!afterPinch, t0: Date.now(), dx: 0 };
      } else {
        g = null;
      }
    };

    vStage.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      vImg.classList.remove('is-anim');
      try { vStage.setPointerCapture(e.pointerId); } catch (err) { /* sin captura */ }
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      beginGesture(false);
    });
    vStage.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (!g) return;
      var k = ids();
      if (g.mode === 'pinch' && k.length >= 2) {
        var a = pts[k[0]], b = pts[k[1]];
        var r = stageRect();
        var ns = clamp(g.s0 * dist(a, b) / g.d0, 1, MAXZ);
        var fx = (a.x + b.x) / 2 - r.left - r.width / 2;
        var fy = (a.y + b.y) / 2 - r.top - r.height / 2;
        var f = ns / g.s0;
        tx = fx - (g.fx0 - g.tx0) * f;
        ty = fy - (g.fy0 - g.ty0) * f;
        sc = ns;
        clampT();
        apply();
      } else if (g.mode === 'one') {
        var dx = e.clientX - g.x0, dy = e.clientY - g.y0;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g.moved = true;
        if (sc > 1.001) {
          tx = g.tx0 + dx; ty = g.ty0 + dy;
          clampT();
          apply();
          vStage.classList.add('is-panning');
        } else if (g.moved) {
          g.dx = dx;
          apply(dx);
        }
      }
    });
    var handleTap = function (e) {
      var r = stageRect();
      var x = e.clientX - r.left - r.width / 2;
      var y = e.clientY - r.top - r.height / 2;
      var now = Date.now();
      if (lastTap && now - lastTap.t < 320 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40) {
        lastTap = null;
        if (sc > 1.001) resetZoom(true); else zoomAt(DBLZ, x, y, true);
      } else {
        lastTap = { t: now, x: x, y: y };
      }
    };
    var endPointer = function (e) {
      if (!pts[e.pointerId]) return;
      var wasOne = g && g.mode === 'one' && ids().length === 1;
      var gg = g;
      delete pts[e.pointerId];
      vStage.classList.remove('is-panning');
      if (wasOne) {
        if (!gg.moved && e.type === 'pointerup' && Date.now() - gg.t0 < 350) {
          handleTap(e);
        } else if (sc <= 1.001 && Math.abs(gg.dx) > 60 && photos.length > 1) {
          show(vi + (gg.dx < 0 ? 1 : -1));
        } else if (sc <= 1.001) {
          anim();
          apply(0);
        }
      }
      beginGesture(true);
    };
    vStage.addEventListener('pointerup', endPointer);
    vStage.addEventListener('pointercancel', endPointer);
    vStage.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = stageRect();
      zoomAt(sc * Math.exp(-e.deltaY * 0.002), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, false);
    }, { passive: false });

    document.addEventListener('keydown', function (e) {
      var t = topLayer();
      if (!t || t.el !== viewer) return;
      if (e.key === 'Escape') { closeViewer(); e.preventDefault(); e.stopPropagation(); }
      else if (e.key === 'ArrowLeft' && photos.length > 1) show(vi - 1);
      else if (e.key === 'ArrowRight' && photos.length > 1) show(vi + 1);
      else if (e.key === '+' || e.key === '=') zoomAt(sc * 1.5, 0, 0, true);
      else if (e.key === '-') zoomAt(sc / 1.5, 0, 0, true);
      else if (e.key === '0') resetZoom(true);
    }, true);
  }

  /* ---------- teclado global: Escape y foco dentro de la capa ---------- */
  document.addEventListener('keydown', function (e) {
    var t = topLayer();
    if (!t) return;
    if (e.key === 'Escape') {
      closeLayer(t.el);
      return;
    }
    if (e.key === 'Tab') {
      var f = focusables(t.el);
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (!t.el.contains(document.activeElement)) { first.focus(); e.preventDefault(); }
      else if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    }
  });

  renderCart();
})();
