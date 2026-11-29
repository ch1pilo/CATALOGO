/* EMPI Shoes - JS de la parte publica. JS puro, sin librerias.
   Cubre: carrusel 3D, inclinacion de tarjetas, filtros (bottom sheet + fetch a la API existente),
   pagina de producto (galeria 3D por color, compartir) y el formulario de WhatsApp. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- toast ---------- */
  var toastTimer;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    $('span', t).textContent = msg;
    t.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-show'); }, 2600);
  }

  /* ---------- coverflow 3D ---------- */
  function Coverflow(root, opts) {
    opts = opts || {};
    var track = $('.cf-track', root);
    var items = [];
    var n = 0, active = 0;
    var dragging = false, startX = 0, dx = 0, suppress = false;
    var timer = null, userPaused = false, hover = false, visible = true;
    var dotsBox = opts.dots || null;
    var self = {};

    function gapPx() {
      var g = parseFloat(getComputedStyle(root).getPropertyValue('--cf-gap'));
      return g > 0 ? g : 120;
    }

    function layout() {
      var frac = dragging ? dx / gapPx() : 0;
      items.forEach(function (it, i) {
        var o = i - active;
        if (n > 2) o = ((o + n / 2) % n + n) % n - n / 2;
        var oe = o + frac;
        var a = Math.min(Math.abs(oe), 3);
        it.style.setProperty('--o', oe.toFixed(3));
        it.style.setProperty('--a', a.toFixed(3));
        it.style.zIndex = String(Math.round(100 - a * 10));
        it.classList.toggle('is-far', Math.abs(o) > 2);
        it.classList.toggle('is-active', i === active);
        if (it.tagName === 'A') it.tabIndex = i === active ? 0 : -1;
      });
    }

    function renderDots() {
      if (!dotsBox) return;
      dotsBox.innerHTML = '';
      if (n < 2) return;
      items.forEach(function (_, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cf-dot';
        b.setAttribute('aria-label', 'Ir al elemento ' + (i + 1) + ' de ' + n);
        b.addEventListener('click', function () { go(i, true); });
        dotsBox.appendChild(b);
      });
      markDots();
    }
    function markDots() {
      if (!dotsBox) return;
      $$('.cf-dot', dotsBox).forEach(function (b, i) { b.setAttribute('aria-current', i === active ? 'true' : 'false'); });
    }

    function go(i, user) {
      if (!n) return;
      active = ((i % n) + n) % n;
      layout();
      markDots();
      if (opts.onChange) opts.onChange(active, items[active]);
      if (user) restart();
    }
    function next(user) { go(active + 1, user); }
    function prev(user) { go(active - 1, user); }

    function stop() { clearInterval(timer); timer = null; }
    function start() {
      stop();
      if (!opts.auto || reduce || userPaused || hover || dragging || !visible || document.hidden || n < 2) return;
      timer = setInterval(function () { next(false); }, opts.interval || 4500);
    }
    function restart() { stop(); start(); }

    function onDown(e) {
      if (n < 2) return;
      if (e.button !== undefined && e.button !== 0) return;
      dragging = true; dx = 0; startX = e.clientX; suppress = false;
      stop();
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }
    function onMove(e) {
      if (!dragging) return;
      dx = e.clientX - startX;
      if (Math.abs(dx) > 6) { suppress = true; root.classList.add('is-dragging'); }
      layout();
    }
    function onUp() {
      if (!dragging) return;
      var moved = dx;
      dragging = false; dx = 0;
      root.classList.remove('is-dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (Math.abs(moved) > Math.max(36, gapPx() * 0.22)) {
        go(moved < 0 ? active + 1 : active - 1, false);
      } else {
        layout();
      }
      setTimeout(function () { suppress = false; }, 30);
      start();
    }

    function bindItems() {
      items = $$('.cf-item', track);
      n = items.length;
      items.forEach(function (it, i) {
        it.addEventListener('click', function (e) {
          if (suppress) { e.preventDefault(); e.stopPropagation(); return; }
          if (i !== active) { e.preventDefault(); go(i, true); }
        });
      });
    }

    root.addEventListener('pointerdown', onDown);
    root.addEventListener('dragstart', function (e) { e.preventDefault(); });
    root.addEventListener('mouseenter', function () { hover = true; stop(); });
    root.addEventListener('mouseleave', function () { hover = false; start(); });
    root.addEventListener('focusin', stop);
    root.addEventListener('focusout', start);
    root.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); next(true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(true); }
    });
    var pb = $('.cf-prev', root), nb = $('.cf-next', root);
    if (pb) pb.addEventListener('click', function () { prev(true); });
    if (nb) nb.addEventListener('click', function () { next(true); });
    document.addEventListener('visibilitychange', start);
    window.addEventListener('resize', layout);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; start(); }).observe(root);
    }

    self.go = go;
    self.refresh = function () { bindItems(); active = 0; renderDots(); layout(); if (opts.onChange) opts.onChange(0, items[0]); start(); };
    self.setPaused = function (p) { userPaused = p; if (p) stop(); else start(); };
    bindItems(); renderDots(); layout(); start();
    return self;
  }

  /* ---------- hero (carrusel de los catalogos) ---------- */
  var heroRoot = $('#hero-cf');
  if (heroRoot) {
    var pad2 = function (v) { return (v < 10 ? '0' : '') + v; };
    var hero = Coverflow(heroRoot, {
      auto: true, interval: 4500, dots: $('#hero-dots'),
      onChange: function (i, el) {
        if (!el) return;
        $('#hi-brand').textContent = el.dataset.brand || '';
        $('#hi-name').textContent = el.dataset.name || '';
        $('#hi-price').textContent = el.dataset.price || '';
        var old = $('#hi-old');
        old.textContent = el.dataset.old || '';
        old.hidden = !el.dataset.old;
        $('#hi-link').setAttribute('href', el.getAttribute('href'));
        $('#hero-num').textContent = pad2(i + 1);
      }
    });
    hero.go(0, false);
    var pauseBtn = $('.cf-pause');
    if (pauseBtn) {
      if (reduce) { pauseBtn.setAttribute('aria-pressed', 'true'); pauseBtn.setAttribute('aria-label', 'Reanudar carrusel'); }
      pauseBtn.addEventListener('click', function () {
        var p = pauseBtn.getAttribute('aria-pressed') !== 'true';
        pauseBtn.setAttribute('aria-pressed', String(p));
        pauseBtn.setAttribute('aria-label', p ? 'Reanudar carrusel' : 'Pausar carrusel');
        hero.setPaused(p);
      });
    }
  }

  /* ---------- tarjetas: inclinacion 3D ---------- */
  function bindTilt(card) {
    if (reduce) return;
    function tilt(e) {
      var r = card.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width - 0.5;
      var py = (e.clientY - r.top) / r.height - 0.5;
      card.style.setProperty('--ry', (px * 12).toFixed(2) + 'deg');
      card.style.setProperty('--rx', (-py * 12).toFixed(2) + 'deg');
      card.classList.add('is-tilting');
    }
    function reset() {
      card.classList.remove('is-tilting');
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--rx', '0deg');
    }
    card.addEventListener('pointerdown', tilt);
    card.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || e.buttons) tilt(e); });
    card.addEventListener('pointerleave', reset);
    card.addEventListener('pointerup', function () { setTimeout(reset, 140); });
    card.addEventListener('pointercancel', reset);
  }

  /* ---------- maqueta: inclinacion en todas las tarjetas (catalogo y mas vendidos) ---------- */
  $$('.card').forEach(bindTilt);

  /* ---------- maqueta: bottom sheet de filtros (sin fetch, solo abre y cierra) ---------- */
  var wrap = $('#filters-wrap'), backdrop = $('.sheet-backdrop'), openBtn = $('.filters-open');
  if (wrap && backdrop && openBtn) {
    var openSheet = function () {
      backdrop.hidden = false;
      requestAnimationFrame(function () { backdrop.classList.add('is-open'); });
      wrap.classList.add('is-open');
      document.body.classList.add('sheet-open');
      openBtn.setAttribute('aria-expanded', 'true');
    };
    var closeSheet = function () {
      wrap.classList.remove('is-open');
      backdrop.classList.remove('is-open');
      document.body.classList.remove('sheet-open');
      openBtn.setAttribute('aria-expanded', 'false');
      setTimeout(function () { backdrop.hidden = true; }, 320);
    };
    openBtn.addEventListener('click', openSheet);
    backdrop.addEventListener('click', closeSheet);
    $('.filters-close').addEventListener('click', closeSheet);
    $('.filters-apply').addEventListener('click', closeSheet);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
  }
})();
