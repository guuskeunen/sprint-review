import type { Labels } from './i18n.ts';

/** Navigation, the count-up of numbers, the self-drawing icons and the presenter window. */
export function script(t: Labels, lang: string): string {
  const L = JSON.stringify({
    presenter: t.presenter,
    prev: t.previousSlide,
    next: t.nextSlide,
    slideOf: t.slideOf,
    noNotes: t.noNotes,
    upNext: t.upNext,
    last: t.lastSlide,
    copy: t.copy,
    copied: t.copied,
    lang,
  }).replace(/</g, '\\u003c');
  return `(function () {
  var L = ${L};
  // The page as it was served, before this script changed anything: what HTML saves on a deck opened from disk.
  var source = '<!doctype html>\\n' + document.documentElement.outerHTML;
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  var progress = document.querySelector('.progress');
  var counter = document.querySelector('.counter');
  var current = 0;
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nf = new Intl.NumberFormat(L.lang);

  // A number counts up from zero when its slide opens.
  function countUp(slide) {
    if (reducedMotion) return;
    Array.prototype.forEach.call(slide.querySelectorAll('[data-count]'), function (el) {
      var target = parseInt(el.getAttribute('data-count'), 10) || 0;
      var startAt = null;
      function step(now) {
        if (startAt === null) startAt = now;
        var k = Math.min(1, (now - startAt) / 600);
        el.textContent = nf.format(Math.round(target * (1 - Math.pow(1 - k, 3))));
        if (k < 1) requestAnimationFrame(step);
      }
      el.textContent = '0';
      requestAnimationFrame(step);
    });
  }

  // A slide with steps (a zoom into the change) takes them before moving on.
  var step = 0;
  function forward() {
    var steps = parseInt(slides[current].getAttribute('data-steps') || '0', 10);
    if (step < steps) { step++; slides[current].classList.add('zoomed'); return; }
    show(current + 1);
  }
  function back() {
    if (step > 0) { step--; slides[current].classList.remove('zoomed'); return; }
    show(current - 1);
  }
  function show(n) {
    n = Math.max(0, Math.min(slides.length - 1, n));
    slides[current].classList.remove('zoomed');
    step = 0;
    slides[current].classList.remove('active');
    current = n;
    slides[current].classList.add('active');
    progress.style.width = ((current + 1) / slides.length * 100) + '%';
    counter.textContent = (current + 1) + ' / ' + slides.length;
    try { if (history.replaceState) history.replaceState(null, '', '#' + (current + 1)); } catch (e) { /* not allowed in an embedded preview */ }
    countUp(slides[current]);
    // Only the open slide's clips play, and none with reduced motion: the poster stays.
    Array.prototype.forEach.call(document.querySelectorAll('video'), function (v) {
      if (!reducedMotion && slides[current].contains(v)) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
      else v.pause();
    });
    tellPresenter();
    // Embedded (the editor's preview, a landing page): tell the page around it where we are.
    if (window.parent !== window) window.parent.postMessage({ type: 'sprint-review:slide', n: current + 1, total: slides.length }, '*');
  }
  // ...and let it move the deck: { type: 'sprint-review:go', to: 3 | 'next' | 'prev' | 'theme-2' }.
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (window.parent === window || e.source !== window.parent || !d || d.type !== 'sprint-review:go') return;
    if (d.to === 'next') forward();
    else if (d.to === 'prev') back();
    else if (typeof d.to === 'number') show(d.to - 1);
    else if (typeof d.to === 'string') {
      // A part of the review, such as theme-2: the slide that shows it (a card counts).
      var at = slides.findIndex(function (s) { return s.getAttribute('data-ref') === d.to || !!s.querySelector('[data-ref="' + d.to.replace(/[^\\w-]/g, '') + '"]'); });
      if (at !== -1) show(at);
    }
  });
  // Edit: only on the deck opened from your own disk, never in a published deck or a preview.
  // A file can't start the editor, so the button opens it when it runs and else shows how to start it.
  var editButton = document.querySelector('.edit-button');
  var editPanel = document.querySelector('.edit-panel');
  var EDITOR = 'http://127.0.0.1:4321/';
  if (location.protocol === 'file:' && window.parent === window && editButton && editPanel) {
    var path = decodeURIComponent(location.pathname).replace(/^\\/([A-Za-z]:)/, '$1').replace(/[^\\/]*$/, 'review.json');
    var command = 'npx @guuskeunen/sprint-review edit "' + path + '"';
    editPanel.querySelector('code').textContent = command;
    editButton.hidden = false;
    editButton.addEventListener('click', function () {
      fetch(EDITOR, { mode: 'no-cors', signal: AbortSignal.timeout ? AbortSignal.timeout(1500) : undefined })
        .then(function () { editPanel.hidden = true; window.open(EDITOR, 'sprint-review-editor'); })
        .catch(function () { editPanel.hidden = !editPanel.hidden; });
    });
    var copyButton = editPanel.querySelector('button');
    copyButton.addEventListener('click', function () {
      navigator.clipboard.writeText(command).then(function () { copyButton.textContent = L.copied; setTimeout(function () { copyButton.textContent = L.copy; }, 1500); });
    });
  }

  // Download: on a deck opened from a website, and on one opened from disk so it can be passed on.
  // Never inside another page. PDF prints every slide as a page; HTML is this deck as one file, which
  // works offline; PowerPoint when a deck.pptx sits beside it.
  var downloadButton = document.querySelector('.download-button');
  var downloadMenu = document.querySelector('.download-menu');
  var fromSite = /^https?:$/.test(location.protocol);
  if ((fromSite || location.protocol === 'file:') && window.parent === window && downloadButton && downloadMenu) {
    var here = location.href.split('#')[0];
    var name = downloadMenu.getAttribute('data-file-name') || 'sprint-review';
    // Save as PDF suggests the page title as the file name: the descriptive name while printing.
    var shownTitle = document.title;
    window.addEventListener('beforeprint', function () { document.title = name; });
    window.addEventListener('afterprint', function () { document.title = shownTitle; });
    var htmlLink = downloadMenu.querySelector('[data-get="html"]');
    // A file can't link to itself as a download, so a deck from disk saves the page as it was opened.
    htmlLink.href = fromSite ? here : URL.createObjectURL(new Blob([source], { type: 'text/html' }));
    htmlLink.setAttribute('download', name + '.html');
    // Opened from disk, Edit has the corner: Download sits just left of it.
    if (editButton && !editButton.hidden) {
      var right = Math.round(window.innerWidth - editButton.getBoundingClientRect().left + 8) + 'px';
      downloadButton.style.right = right;
      downloadMenu.style.right = right;
    }
    var pptxLink = downloadMenu.querySelector('[data-get="pptx"]');
    var pptxUrl = new URL('deck.pptx', here).href;
    var offerPptx = function () {
      pptxLink.href = pptxUrl;
      pptxLink.setAttribute('download', name + '.pptx');
      pptxLink.hidden = false;
    };
    // A file can't look for its neighbors, so a deck from disk says itself whether a deck.pptx was written beside it.
    if (fromSite) fetch(pptxUrl, { method: 'HEAD' }).then(function (r) { if (r.ok) offerPptx(); }).catch(function () {});
    else if (downloadMenu.hasAttribute('data-pptx-beside')) offerPptx();
    var setOpen = function (open) { downloadMenu.hidden = !open; downloadButton.setAttribute('aria-expanded', String(open)); };
    downloadButton.hidden = false;
    downloadButton.setAttribute('aria-expanded', 'false');
    downloadButton.addEventListener('click', function () { setOpen(downloadMenu.hidden); });
    downloadMenu.querySelector('[data-get="pdf"]').addEventListener('click', function () { setOpen(false); window.print(); });
    downloadMenu.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.download-button, .download-menu')) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
  }

  window.addEventListener('hashchange', function () {
    var n = parseInt((location.hash || '').slice(1), 10);
    if (n > 0 && n - 1 !== current) show(n - 1);
  });

  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.closest && e.target.closest('.edit-button, .edit-panel, .download-button, .download-menu')) return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].indexOf(e.key) !== -1) { e.preventDefault(); forward(); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].indexOf(e.key) !== -1) { e.preventDefault(); back(); }
    else if (e.key === 'Home') show(0);
    else if (e.key === 'End') show(slides.length - 1);
    else if (e.key === 'n' || e.key === 'N') document.body.classList.toggle('show-notes');
    else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
    else if (e.key === 'p' || e.key === 'P') openPresenter();
  });

  function toggleFullscreen() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(function () {});
    } catch (e) {}
  }

  var hint = document.querySelector('.hint');
  var hintTimer = null;
  function wakeHint() {
    hint.classList.remove('quiet');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { hint.classList.add('quiet'); }, 4000);
  }
  document.addEventListener('mousemove', wakeHint);

  // The presenter window: notes, the next slide and a timer, for the presenter's own screen.
  var presenter = null;
  var startedAt = null;
  function slideTitle(slide) {
    var h = slide && slide.querySelector('h1, h2');
    return h ? h.textContent.trim() : '';
  }
  function fmt(s, v) { return s.replace(/\\{(\\w+)\\}/g, function (m, k) { return k in v ? v[k] : m; }); }
  function tellPresenter() {
    if (!presenter || presenter.closed) return;
    var notes = slides[current].querySelector('.notes');
    presenter.postMessage({
      type: 'state',
      place: fmt(L.slideOf, { n: current + 1, total: slides.length }),
      title: slideTitle(slides[current]),
      next: current + 1 < slides.length ? fmt(L.upNext, { title: slideTitle(slides[current + 1]) }) : L.last,
      notes: notes ? notes.textContent.trim() : '',
      startedAt: startedAt
    }, '*');
  }
  function openPresenter() {
    if (presenter && !presenter.closed) { presenter.focus(); return; }
    // Labels come from the config: escaped before they go into the presenter window's HTML.
    var h = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    var page = '<!doctype html><html><head><meta charset="utf-8"><title>' + h(L.presenter) + '</title><style>'
      + 'body{margin:0;font-family:ui-sans-serif,system-ui,sans-serif;background:#0f172a;color:#e2e8f0;display:grid;grid-template-rows:auto 1fr auto;height:100vh}'
      + 'header,footer{display:flex;justify-content:space-between;align-items:center;padding:16px 24px;font-size:14px;color:#94a3b8}'
      + 'main{padding:8px 24px;overflow:auto}h1{font-size:28px;margin:0 0 16px;color:#fff}#notes{font-size:22px;line-height:1.5;white-space:pre-line}'
      + '.empty{color:#64748b}#time{font-variant-numeric:tabular-nums;font-size:22px;color:#fff}'
      + 'button{font:inherit;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:8px 16px;cursor:pointer}button:hover{background:#334155}'
      + '</style></head><body><header><span id="place"></span><span id="time">0:00</span></header>'
      + '<main><h1 id="title"></h1><p id="notes"></p></main>'
      + '<footer><button id="prev">' + h(L.prev) + '</button><span id="next"></span><button id="forward">' + h(L.next) + '</button></footer>'
      + '<script>var since=null,empty=' + JSON.stringify(L.noNotes) + ';'
      + 'function go(to){opener&&opener.postMessage({type:"go",to:to},"*")}'
      + 'document.getElementById("prev").onclick=function(){go("prev")};document.getElementById("forward").onclick=function(){go("next")};'
      + 'addEventListener("keydown",function(e){if(["ArrowRight","ArrowDown","PageDown"," ","Enter"].indexOf(e.key)>-1){e.preventDefault();go("next")}else if(["ArrowLeft","ArrowUp","PageUp","Backspace"].indexOf(e.key)>-1){e.preventDefault();go("prev")}});'
      + 'addEventListener("message",function(e){var s=e.data;if(!s||s.type!=="state")return;since=s.startedAt;'
      + 'document.getElementById("place").textContent=s.place;document.getElementById("title").textContent=s.title;'
      + 'var n=document.getElementById("notes");n.textContent=s.notes||empty;n.className=s.notes?"":"empty";'
      + 'document.getElementById("next").textContent=s.next});'
      + 'setInterval(function(){if(!since)return;var t=Math.floor((Date.now()-since)/1000);document.getElementById("time").textContent=Math.floor(t/60)+":"+String(t%60).padStart(2,"0")},1000);'
      + 'opener&&opener.postMessage({type:"ready"},"*");<\\/script></body></html>';
    var url = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
    presenter = window.open(url, 'sprint-review-presenter', 'popup,width=900,height=560');
    if (!presenter) document.body.classList.add('show-notes');
  }
  window.addEventListener('message', function (e) {
    if (!presenter || e.source !== presenter || !e.data) return;
    if (e.data.type === 'ready') { if (startedAt === null) startedAt = Date.now(); tellPresenter(); }
    else if (e.data.type === 'go') { if (e.data.to === 'prev') back(); else forward(); }
  });
  function onEdit(e) { return e.target && e.target.closest && e.target.closest('.edit-button, .edit-panel, .download-button, .download-menu'); }
  document.addEventListener('click', function (e) {
    if (onEdit(e)) return;
    if (e.clientX < window.innerWidth / 3) back(); else forward();
  });
  var touchX = null;
  document.addEventListener('touchstart', function (e) { touchX = e.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (touchX === null) return;
    var dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 40) { if (dx < 0) forward(); else back(); }
    touchX = null;
  });

  // The icons draw themselves: every shape gets a length of 1.
  Array.prototype.forEach.call(document.querySelectorAll('.tile .icon, .card-icon .icon'), function (icon) {
    Array.prototype.forEach.call(icon.querySelectorAll('path, circle, rect, line, polyline, polygon, ellipse'), function (shape) {
      shape.setAttribute('pathLength', '1');
    });
    icon.classList.add('draw');
  });

  var start = parseInt((location.hash || '').slice(1), 10);
  show(start > 0 ? start - 1 : 0);
  wakeHint();
})();`;
}
