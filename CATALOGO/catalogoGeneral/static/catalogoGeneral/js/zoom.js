/* EMPI Shoes - zoom del detalle de producto. JS puro, sin librerias.
   - Escritorio: lupa que amplia la zona bajo el cursor sobre la foto activa.
   - Visor a pantalla completa: pellizco, doble toque, deslizar, rueda, +/- y Escape.
   Usa la galeria de empi.js (window.EmpiProducto: fotos del color elegido) y las capas de carrito.js (window.EmpiCapas). */
(function () {
  'use strict';

  var galTrack = document.getElementById('gal-track');
  var viewer = document.getElementById('viewer');
  var zoomBtn = document.getElementById('gal-zoom');
  var G = window.EmpiProducto, capas = window.EmpiCapas;
  if (!galTrack || !viewer || !G || !capas) return;

  function $(s, r) { return (r || document).querySelector(s); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ---------- escritorio: lupa al pasar el cursor ---------- */
  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var lensDisc = null;
  function lensOff() {
    if (lensDisc) { lensDisc.classList.remove('is-lens'); lensDisc = null; }
  }
  if (canHover) {
    galTrack.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || e.buttons) { lensOff(); return; }
      var item = e.target.closest('.cf-item.is-active');
      var disc = item && $('.disc', item);
      if (!disc) { lensOff(); return; }
      var r = disc.getBoundingClientRect();
      disc.style.setProperty('--zx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
      disc.style.setProperty('--zy', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
      if (lensDisc !== disc) { lensOff(); lensDisc = disc; }
      disc.classList.add('is-lens');
    });
    galTrack.addEventListener('pointerleave', lensOff);
    galTrack.addEventListener('pointerdown', lensOff);
  }

  /* ---------- abrir el visor: clic en la foto activa o boton lupa ---------- */
  var downX = 0, downY = 0;
  galTrack.addEventListener('pointerdown', function (e) { downX = e.clientX; downY = e.clientY; }, true);
  /* captura: corre antes que el clic del coverflow, asi un clic que solo activa otra foto no abre el visor */
  galTrack.addEventListener('click', function (e) {
    var item = e.target.closest('.cf-item');
    if (!item || !item.classList.contains('is-active')) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // fue un arrastre
    openViewer(G.activo(), item);
  }, true);
  if (zoomBtn) zoomBtn.addEventListener('click', function () { openViewer(G.activo(), zoomBtn); });

  /* ---------- visor ---------- */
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

  function openViewer(i, trigger) {
    photos = G.fotos();
    if (!photos.length) return;
    viewer.classList.toggle('has-many', photos.length > 1);
    show(i);
    capas.open(viewer, trigger, vClose);
  }
  var closeViewer = function () {
    G.ir(vi);
    capas.close(viewer);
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

  /* captura: corre antes que el Escape general de carrito.js para cerrar el visor y devolver la foto a la galeria */
  document.addEventListener('keydown', function (e) {
    var t = capas.top();
    if (!t || t.el !== viewer) return;
    if (e.key === 'Escape') { closeViewer(); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === 'ArrowLeft' && photos.length > 1) show(vi - 1);
    else if (e.key === 'ArrowRight' && photos.length > 1) show(vi + 1);
    else if (e.key === '+' || e.key === '=') zoomAt(sc * 1.5, 0, 0, true);
    else if (e.key === '-') zoomAt(sc / 1.5, 0, 0, true);
    else if (e.key === '0') resetZoom(true);
  }, true);
})();
