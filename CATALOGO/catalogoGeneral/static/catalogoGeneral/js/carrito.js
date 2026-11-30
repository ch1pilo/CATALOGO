/* EMPI Shoes - carrito. JS puro, sin librerias.
   Cubre: capas (hojas, panel, visor) con foco/Escape, boton "Agregar" (hoja talla/color/cantidad),
   carrito en localStorage y envio del pedido por WhatsApp.
   El navegador guarda SOLO id, talla, color y cantidad. Nombre, precio, total y la URL de WhatsApp
   los devuelve siempre el backend (carrito/validar/), que revalida todo contra la base de datos. */
(function () {
  'use strict';

  var STORAGE_KEY = 'empi_carrito_v1';
  var MAX_QTY = 20; // el backend usa el mismo tope por linea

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
  function money(v) { var n = Math.round(Number(v) * 100) / 100; return '$' + (n % 1 === 0 ? String(n) : n.toFixed(2)); }
  function hexValido(h) { return /^#[0-9a-fA-F]{3,8}$/.test(h || '') ? h : '#ffffff'; }
  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function toast(msg) { if (window.empiToast) window.empiToast(msg); }
  function csrf() {
    var m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    if (m) return decodeURIComponent(m[1]);
    var i = $('input[name="csrfmiddlewaretoken"]');
    return i ? i.value : '';
  }
  function postJSON(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf() },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; });
    });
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
    document.body.classList.toggle('layer-open', layers.length > 0);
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

  /* el visor de zoom (zoom.js) usa el mismo manejo de capas */
  window.EmpiCapas = { open: openLayer, close: closeLayer, top: topLayer };

  /* ---------- carrito (localStorage: id, talla, color, cantidad) ---------- */
  var cartEl = $('#sheet-cart');
  var addEl = $('#sheet-add');
  var cart = loadCart();

  function entero(v) { return typeof v === 'number' && v % 1 === 0 && v >= 1; }
  function validItem(it) {
    return it && typeof it === 'object' && entero(it.id) && entero(it.qty) &&
      (it.talla === null || entero(it.talla)) && (it.color === null || entero(it.color));
  }
  function loadCart() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(validItem).map(function (it) {
        return { id: it.id, talla: it.talla, color: it.color, qty: Math.min(it.qty, MAX_QTY) };
      }) : [];
    } catch (e) { return []; }
  }
  function saveCart() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart)); } catch (e) { /* sin almacenamiento: el carrito vive solo en esta pagina */ }
  }
  function keyOf(it) { return [it.id, it.talla === null ? '' : it.talla, it.color === null ? '' : it.color].join('|'); }
  function findItem(key) {
    for (var i = 0; i < cart.length; i++) if (keyOf(cart[i]) === key) return cart[i];
    return null;
  }
  function countItems() { return cart.reduce(function (n, it) { return n + it.qty; }, 0); }

  function addToCart(id, talla, color, qty) {
    var found = findItem(keyOf({ id: id, talla: talla, color: color }));
    if (found) found.qty = Math.min(found.qty + qty, MAX_QTY);
    else cart.push({ id: id, talla: talla, color: color, qty: Math.min(qty, MAX_QTY) });
    saveCart();
    renderBadge(true);
  }
  function setQty(key, qty) {
    var it = findItem(key);
    if (!it) return;
    it.qty = clamp(qty, 1, MAX_QTY);
    saveCart();
    renderCart();
    refresh();
  }
  function removeKeys(keys) {
    cart = cart.filter(function (it) { return keys.indexOf(keyOf(it)) < 0; });
    saveCart();
    renderCart();
    if (cart.length) refresh();
  }

  /* ---------- respuesta del backend: precios, total, invalidos ---------- */
  var server = { lines: {}, invalid: {}, total: null, loading: false, error: '' };
  var seq = 0;

  function lineKey(l) { return keyOf({ id: l.producto, talla: l.talla, color: l.color }); }

  function pedido() {
    return cart.map(function (it) { return { producto: it.id, talla: it.talla, color: it.color, cantidad: it.qty }; });
  }
  /* pide al backend los datos del carrito actual; ignora respuestas viejas */
  function consultar() {
    var mi = ++seq;
    server.loading = true;
    server.error = '';
    return postJSON(cartEl.dataset.urlValidar, { items: pedido() }).then(function (res) {
      if (mi !== seq) return null;
      server.loading = false;
      var d = res.data || {};
      if (res.status === 503) {
        server.error = 'La tienda aún no tiene un WhatsApp configurado. Intenta más tarde.';
        return d;
      }
      if (!d.items) {
        server.error = res.status === 403 ? 'Tu sesión expiró. Recarga la página e inténtalo de nuevo.' : 'No pudimos revisar tu carrito. Intenta de nuevo.';
        return d;
      }
      server.lines = {}; server.invalid = {};
      d.items.forEach(function (l) { server.lines[lineKey(l)] = l; });
      (d.invalidos || []).forEach(function (l) { server.invalid[lineKey(l)] = l; });
      server.total = d.total;
      return d;
    }).catch(function () {
      if (mi !== seq) return null;
      server.loading = false;
      server.error = 'Sin conexión. Revisa tu internet e intenta de nuevo.';
      return null;
    });
  }
  function refresh() {
    if (!cart.length || !cartEl) return Promise.resolve(null);
    var p = consultar();
    renderCart();
    return p.then(function (d) { renderCart(); return d; });
  }

  /* ---------- pintar contador y panel ---------- */
  var badge = $('#cart-count');
  var listEl = $('#cart-list');
  var emptyEl = $('#cart-empty');
  var footEl = $('#cart-foot');
  var sendEl = $('#cart-send');
  var cleanEl = $('#cart-clean');
  var errEl = $('#cart-error');

  function renderBadge(bump) {
    var n = countItems();
    if (badge) {
      badge.textContent = n > 99 ? '99+' : String(n);
      badge.classList.toggle('is-empty', n === 0);
      if (bump) {
        badge.classList.remove('is-bump');
        void badge.offsetWidth;
        badge.classList.add('is-bump');
      }
    }
    $$('.js-open-cart').forEach(function (b) {
      b.setAttribute('aria-label', 'Abrir carrito, ' + n + (n === 1 ? ' producto' : ' productos'));
    });
    var titleN = $('#cart-title-n');
    if (titleN) titleN.textContent = n ? '(' + n + ')' : '';
  }

  function focusInfo() {
    var a = document.activeElement;
    if (!a || !listEl || !listEl.contains(a)) return null;
    var li = a.closest('.cart-item');
    return li ? { key: li.getAttribute('data-key'), act: a.getAttribute('data-act') } : null;
  }
  function restoreFocus(info) {
    if (!info) return;
    function fila(k) { return $$('.cart-item', listEl).filter(function (li) { return li.getAttribute('data-key') === k; })[0]; }
    var li = fila(info.key);
    var target = li && $('[data-act="' + info.act + '"]', li);
    if (!target || target.disabled) target = li && $('[data-act="remove"]', li);
    if (!target) target = $('.cart-item [data-act="remove"]', listEl) || $('.js-close', cartEl);
    if (target) target.focus({ preventScroll: true });
  }

  function colorDot(hex) {
    var d = make('span', 'dot');
    d.style.setProperty('--c', hexValido(hex));
    return d;
  }

  function renderCart() {
    renderBadge(false);
    if (!cartEl) return;
    var info = focusInfo();
    listEl.textContent = '';
    var hayInvalidos = false;
    var total = 0;
    var completo = true;

    cart.forEach(function (it) {
      var key = keyOf(it);
      var l = server.lines[key];
      var bad = server.invalid[key];
      var li = make('li', 'cart-item');
      li.setAttribute('data-key', key);

      var img = make('img');
      img.alt = ''; img.width = 72; img.height = 72;
      var infoBox = make('div', 'ci-info');
      var rm = make('button', 'icon-btn ci-remove');
      rm.type = 'button';
      rm.setAttribute('data-act', 'remove');
      rm.innerHTML = ICON.trash;

      if (l) {
        img.src = l.imagen;
        infoBox.appendChild(make('span', 'brand-tag', l.marca));
        infoBox.appendChild(make('span', 'ci-name', l.nombre));
        var meta = make('span', 'ci-meta');
        if (l.talla_valor) meta.appendChild(make('span', null, 'Talla ' + l.talla_valor));
        if (l.color_nombre) { meta.appendChild(colorDot(l.color_hex)); meta.appendChild(make('span', null, l.color_nombre)); }
        infoBox.appendChild(meta);
        infoBox.appendChild(make('span', 'price', money(l.precio) + ' c/u'));
        rm.setAttribute('aria-label', 'Quitar ' + l.nombre + ' del carrito');
        total += Number(l.precio) * it.qty;
      } else if (bad) {
        hayInvalidos = true;
        li.classList.add('is-invalid');
        if (bad.imagen) img.src = bad.imagen;
        if (bad.marca) infoBox.appendChild(make('span', 'brand-tag', bad.marca));
        infoBox.appendChild(make('span', 'ci-name', bad.nombre || 'Producto no disponible'));
        infoBox.appendChild(make('span', 'ci-error', bad.mensaje || 'Ya no está disponible.'));
        rm.setAttribute('aria-label', 'Quitar producto no disponible del carrito');
      } else {
        completo = false;
        infoBox.appendChild(make('span', 'ci-name', server.error ? 'No se pudo cargar' : 'Cargando...'));
        rm.setAttribute('aria-label', 'Quitar del carrito');
      }
      li.appendChild(img);
      li.appendChild(infoBox);
      li.appendChild(rm);

      if (l || !bad) {
        var row = make('div', 'ci-row');
        var qty = make('div', 'qty');
        qty.setAttribute('role', 'group');
        qty.setAttribute('aria-label', 'Cantidad' + (l ? ' de ' + l.nombre : ''));
        var minus = make('button'); minus.type = 'button'; minus.innerHTML = ICON.minus;
        minus.setAttribute('data-act', 'minus'); minus.setAttribute('aria-label', 'Quitar una unidad'); minus.disabled = it.qty <= 1;
        var out = make('output', null, String(it.qty));
        var plus = make('button'); plus.type = 'button'; plus.innerHTML = ICON.plus;
        plus.setAttribute('data-act', 'plus'); plus.setAttribute('aria-label', 'Agregar una unidad'); plus.disabled = it.qty >= MAX_QTY;
        qty.appendChild(minus); qty.appendChild(out); qty.appendChild(plus);
        row.appendChild(qty);
        row.appendChild(make('span', 'ci-sub', l ? money(Number(l.precio) * it.qty) : ''));
        li.appendChild(row);
      }
      listEl.appendChild(li);
    });

    var empty = cart.length === 0;
    listEl.hidden = empty;
    emptyEl.hidden = !empty;
    footEl.hidden = empty;
    if (!empty) {
      var totalTxt;
      if (hayInvalidos || (server.loading && completo)) totalTxt = money(total); // suma con los precios que dio el backend
      else if (!completo) totalTxt = '...';
      else totalTxt = server.total !== null ? money(server.total) : money(total);
      $('#cart-total').textContent = totalTxt;
      errEl.hidden = !server.error;
      errEl.textContent = server.error;
      cleanEl.hidden = !hayInvalidos;
      sendEl.disabled = hayInvalidos || server.loading || (!completo && !server.error);
      sendEl.setAttribute('aria-busy', server.loading ? 'true' : 'false');
    }
    restoreFocus(info);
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
    else if (act === 'remove') removeKeys([key]);
  });

  if (cleanEl) cleanEl.addEventListener('click', function () {
    removeKeys(Object.keys(server.invalid));
  });

  /* enviar: se revalida otra vez y se abre la URL de WhatsApp que arma el backend */
  if (sendEl) sendEl.addEventListener('click', function () {
    if (!cart.length || sendEl.disabled) return;
    var p = consultar();
    renderCart();
    p.then(function (d) {
      renderCart();
      if (d && d.ok && d.url_wa) {
        window.location.href = d.url_wa;
      } else if (d && d.invalidos && d.invalidos.length) {
        toast('Algunos productos ya no están disponibles. Revísalos en tu carrito.');
      }
    });
  });

  window.addEventListener('storage', function (e) {
    if (e.key === STORAGE_KEY) {
      cart = loadCart();
      renderBadge(false);
      if (cartEl && cartEl.classList.contains('is-open')) { renderCart(); refresh(); }
    }
  });

  /* ---------- hoja: elegir talla, color y cantidad ---------- */
  var add = { p: null, color: null, talla: null, qty: 1 };

  function refreshAdd() {
    var p = add.p;
    var c = p.colores.filter(function (x) { return x.id === add.color; })[0];
    var t = p.tallas.filter(function (x) { return x.id === add.talla; })[0];
    $('#add-color-name').textContent = c ? c.nombre : 'sin elegir';
    $('#add-size-name').textContent = t ? t.valor : 'sin elegir';
    $('#add-qty').textContent = String(add.qty);
    $('#add-minus').disabled = add.qty <= 1;
    $('#add-plus').disabled = add.qty >= MAX_QTY;
    $('#add-submit-text').textContent = 'Agregar al carrito · ' + money(Number(p.precio) * add.qty);
    $('#add-img').src = (c && c.imagen) || p.imagen;
  }
  function showAddError(msg) {
    var er = $('#add-error');
    er.textContent = msg;
    er.hidden = !msg;
  }
  function radioOption(group, name, value, kind, label, hex) {
    var wrap = make('label', kind === 'color' ? 'sw-wrap' : 'size');
    var input = make('input', 'sr-only');
    input.type = 'radio'; input.name = name; input.value = String(value);
    wrap.appendChild(input);
    if (kind === 'color') {
      var sw = make('span', 'sw');
      sw.style.setProperty('--c', hexValido(hex));
      wrap.appendChild(sw);
      wrap.appendChild(make('span', 'sr-only', label));
    } else {
      wrap.appendChild(make('span', null, label));
    }
    group.appendChild(wrap);
    return input;
  }

  function mostrarAdd(p, trigger, pre) {
    add = { p: p, color: null, talla: null, qty: 1 };
    $('#add-img').alt = p.marca + ' ' + p.nombre;
    $('#add-brand').textContent = p.marca;
    $('#add-name').textContent = p.nombre;
    var price = $('#add-price');
    price.textContent = '';
    price.appendChild(make('strong', null, money(p.precio)));
    if (p.precio_anterior) { var s = make('s', null, money(p.precio_anterior)); s.setAttribute('aria-label', 'Precio anterior'); price.appendChild(s); }

    var cBox = $('#add-colors'), sBox = $('#add-sizes');
    cBox.textContent = ''; sBox.textContent = '';
    $('#add-colors-box').hidden = !p.colores.length;
    $('#add-sizes-box').hidden = !p.tallas.length;
    var cIn = p.colores.map(function (c) { return radioOption(cBox, 'color', c.id, 'color', c.nombre, c.hex); });
    var tIn = p.tallas.map(function (t) { return radioOption(sBox, 'talla', t.id, 'size', t.valor); });

    function elegir(inputs, lista, id) {
      var i = -1;
      lista.forEach(function (x, k) { if (x.id === id) i = k; });
      if (i < 0 && lista.length === 1) i = 0;
      if (i >= 0) inputs[i].checked = true;
      return i >= 0 ? lista[i].id : null;
    }
    add.color = elegir(cIn, p.colores, pre && pre.color);
    add.talla = elegir(tIn, p.tallas, pre && pre.talla);
    showAddError('');
    refreshAdd();
    openLayer(addEl, trigger);
  }

  /* la pagina de detalle ya tiene color y talla elegidos: la hoja los hereda */
  function preseleccion() {
    var c = $('#p-colors input:checked'), t = $('#p-sizes input:checked');
    return { color: c ? Number(c.dataset.id) : null, talla: t ? Number(t.dataset.id) : null };
  }

  function openAdd(id, trigger) {
    if (!addEl || !trigger || trigger.disabled) return;
    var pre = trigger.closest('#producto') || trigger.closest('#buybar') ? preseleccion() : null;
    trigger.disabled = true;
    fetch(addEl.dataset.urlProducto.replace(/\/0\/$/, '/' + encodeURIComponent(id) + '/'), { headers: { 'X-Requested-With': 'XMLHttpRequest' } })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; }); })
      .then(function (res) {
        trigger.disabled = false;
        if (res.status === 200 && res.data && res.data.id) mostrarAdd(res.data, trigger, pre);
        else if (res.status === 409) toast('Este producto está agotado.');
        else if (res.status === 404) toast('Este producto ya no está disponible.');
        else toast('No pudimos cargar el producto. Intenta de nuevo.');
      })
      .catch(function () {
        trigger.disabled = false;
        toast('Sin conexión. Revisa tu internet e intenta de nuevo.');
      });
  }

  if (addEl) {
    $('#add-colors').addEventListener('change', function (e) { add.color = Number(e.target.value); showAddError(''); refreshAdd(); });
    $('#add-sizes').addEventListener('change', function (e) { add.talla = Number(e.target.value); showAddError(''); refreshAdd(); });
    $('#add-minus').addEventListener('click', function () { add.qty = Math.max(1, add.qty - 1); refreshAdd(); });
    $('#add-plus').addEventListener('click', function () { add.qty = Math.min(MAX_QTY, add.qty + 1); refreshAdd(); });
    $('#add-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var p = add.p;
      var missing = [];
      if (p.colores.length && add.color === null) missing.push('el color');
      if (p.tallas.length && add.talla === null) missing.push('la talla');
      if (missing.length) {
        showAddError('Elige ' + missing.join(' y ') + ' para continuar.');
        var first = (p.colores.length && add.color === null) ? $('#add-colors input') : $('#add-sizes input');
        if (first) first.focus();
        return;
      }
      addToCart(p.id, add.talla, add.color, add.qty);
      var c = p.colores.filter(function (x) { return x.id === add.color; })[0];
      var t = p.tallas.filter(function (x) { return x.id === add.talla; })[0];
      var msg = p.nombre + (t ? ', talla ' + t.valor : '') + (c ? ', ' + c.nombre : '') + ' agregado al carrito';
      closeLayer(addEl);
      toast(msg);
    });
  }

  /* ---------- clics globales ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.js-add');
    if (b) { openAdd(Number(b.getAttribute('data-id')), b); return; }
    b = e.target.closest('.js-open-cart');
    if (b && cartEl) { openLayer(cartEl, b); refresh(); return; }
    b = e.target.closest('.js-close');
    if (b) { var sh = b.closest('.sheet'); if (sh) closeLayer(sh); return; }
    if (e.target.closest('[data-close-layers]')) closeAllSheets();
  });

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

  renderBadge(false);
  if (cartEl) renderCart();
})();
