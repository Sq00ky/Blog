/*!
 * site.js: nav bar (search, light/dark toggle, shortcuts) and page behaviour
 * for the home page, /posts, /tags and post pages. Content is rendered by
 * Jekyll; this only enhances it.
 */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const NAV_H = 56;
  const smooth = () => (reduceMotion ? 'auto' : 'smooth');

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const human = dt => { const [y, m, dd] = dt.split('-').map(Number); return `${MON[m - 1]} ${dd}, ${y}`; };
  function hl(text, query) {
    if (!query) return esc(text);
    const low = text.toLowerCase();
    let out = '', i = 0, j;
    while ((j = low.indexOf(query, i)) !== -1) { out += esc(text.slice(i, j)) + '<mark>' + esc(text.slice(j, j + query.length)) + '</mark>'; i = j + query.length; }
    return out + esc(text.slice(i));
  }
  // anchor id for a tag; must match the Liquid in tags.html and the post layout
  const tagId = t => t.trim().toLowerCase().replace(/ /g, '-');
  function copyText(text) {
    const fallback = () => new Promise((res, rej) => {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove(); ok ? res() : rej(new Error('copy failed'));
    });
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).catch(fallback);
    return fallback();
  }
  const ICON_COPY = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.6v-.5a1.6 1.6 0 0 0-1.6-1.6H4.1a1.6 1.6 0 0 0-1.6 1.6v4.8a1.6 1.6 0 0 0 1.6 1.6h.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
  const ICON_CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  let POSTS = [];
  try { POSTS = JSON.parse($('#site-posts').textContent).map(p => ({ title: p.t, url: p.u, date: p.d, tags: p.g || [] })); } catch (e) {}

  /* ================= light / dark ================= */
  const themeBtn = $('#theme-toggle');
  function setTheme(light, save) {
    root.classList.toggle('light', light);
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', String(light));
      themeBtn.setAttribute('aria-label', light ? 'Switch to dark mode' : 'Switch to light mode');
      themeBtn.title = light ? 'Dark mode' : 'Light mode';
    }
    if (save) { try { localStorage.setItem('theme', light ? 'light' : 'dark'); } catch (e) {} }
  }
  setTheme(root.classList.contains('light'), false);
  if (themeBtn) themeBtn.addEventListener('click', () => setTheme(!root.classList.contains('light'), true));

  /* ================= nav: search box + shortcuts ================= */
  const box = $('#search'), q = $('#q'), clearBtn = $('#clear');
  const syncQ = () => box.classList.toggle('has-q', !!q.value);
  box.addEventListener('mousedown', e => { if (!e.target.closest('input,button,a,.results')) { e.preventDefault(); q.focus(); } });
  q.addEventListener('input', syncQ);
  clearBtn.addEventListener('click', () => { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); q.focus(); });
  // shortcuts work but aren't shown: / search, 1 home, 2 posts, 3 tags
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
    if (e.key === '/') { e.preventDefault(); q.focus(); q.select(); }
    else if (e.key === '1' || e.key === '2' || e.key === '3') { const a = $(`.links [data-key="${e.key}"]`); if (a) a.click(); }
  });

  /* ================= list pages (home, /posts): filter the list in place ================= */
  const list = $('#post-list');
  if (list) {
    const rows = $$('li', list).map(li => ({ li, title: li.dataset.title, t: $('.t', li) }));
    const meta = $('#meta'), empty = $('#empty');
    const metaDefault = meta ? meta.textContent : '';
    let shown = rows.slice(), sel = -1, query = '';
    const mark = (i, on) => { if (shown[i]) shown[i].li.classList.toggle('is-sel', on); };
    function filter() {
      query = q.value.trim().toLowerCase();
      mark(sel, false);
      shown = [];
      for (const r of rows) {
        const hit = !query || r.title.toLowerCase().includes(query);
        r.li.hidden = !hit;
        r.t.innerHTML = hl(r.title, query);
        if (hit) shown.push(r);
      }
      sel = query && shown.length ? 0 : -1;
      mark(sel, true);
      if (empty) { empty.hidden = shown.length > 0; $('span', empty).textContent = `No posts match “${q.value.trim()}”.`; }
      if (meta) meta.textContent = query ? `${shown.length} of ${rows.length} posts` : metaDefault;
    }
    function select(i, reveal = true) {
      if (!shown.length) return;
      i = Math.max(0, Math.min(shown.length - 1, i));
      mark(sel, false); sel = i; mark(sel, true);
      if (reveal) {
        const r = shown[i].li.getBoundingClientRect();
        if (r.top < NAV_H + 8) scrollBy(0, r.top - NAV_H - 8);
        else if (r.bottom > innerHeight - 8) scrollBy(0, r.bottom - innerHeight + 8);
      }
    }
    const open = () => { if (shown[sel]) $('a', shown[sel].li).click(); };
    const clearSearch = () => { q.value = ''; syncQ(); filter(); };
    q.addEventListener('input', filter);
    if (empty) $('button', empty).addEventListener('click', () => { clearSearch(); q.focus(); });
    list.addEventListener('mousemove', e => {
      const li = e.target.closest('li'); if (!li) return;
      const i = shown.findIndex(r => r.li === li);
      if (i >= 0 && i !== sel) select(i, false);
    });
    list.addEventListener('mouseleave', () => { if (!query) { mark(sel, false); sel = -1; } });
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target === q) {
        if (e.key === 'Escape') { e.preventDefault(); if (q.value) clearSearch(); else q.blur(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); select(sel + 1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); select(sel - 1); }
        else if (e.key === 'Enter') { e.preventDefault(); open(); }
        return;
      }
      if (e.target.closest && e.target.closest('input,textarea')) return;
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); select(sel + 1); }
      else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); select(sel - 1); }
      else if (e.key === 'Enter' && sel >= 0 && !e.target.closest('a,button')) { e.preventDefault(); open(); }
      else if (e.key === 'Escape' && q.value) clearSearch();
    });
    // the current page's own nav link scrolls back to the top instead of reloading
    const self = $('.links a[aria-current="page"]');
    if (self) self.addEventListener('click', e => { e.preventDefault(); scrollTo({ top: 0, behavior: smooth() }); });
  } else {
    /* ================= other pages: search opens a results dropdown ================= */
    const results = $('#results');
    let items = [], sel = 0;
    const show = () => {
      const query = q.value.trim().toLowerCase();
      if (!query) { results.hidden = true; return; }
      const all = POSTS.filter(p => p.title.toLowerCase().includes(query));
      items = all.slice(0, 8); sel = 0;
      results.innerHTML = items.length
        ? items.map((p, i) => `<a href="${esc(p.url)}" data-i="${i}"${i === 0 ? ' class="is-sel"' : ''}><span>${hl(p.title, query)}</span><time datetime="${p.date}">${human(p.date)}</time></a>`).join('') +
          (all.length > items.length ? `<div class="more">${all.length - items.length} more, refine the search</div>` : '')
        : `<div class="none">No posts match “${esc(q.value.trim())}”.</div>`;
      results.hidden = false;
    };
    const move = dd => {
      if (!items.length) return;
      const as = $$('a', results);
      as[sel].classList.remove('is-sel');
      sel = (sel + dd + items.length) % items.length;
      as[sel].classList.add('is-sel');
      as[sel].scrollIntoView({ block: 'nearest' });
    };
    q.addEventListener('input', show);
    q.addEventListener('focus', () => { if (q.value.trim()) show(); });
    q.addEventListener('blur', () => setTimeout(() => { results.hidden = true; }, 150));
    results.addEventListener('mousemove', e => {
      const a = e.target.closest('a[data-i]'); if (!a || +a.dataset.i === sel) return;
      $$('a', results)[sel].classList.remove('is-sel'); sel = +a.dataset.i; a.classList.add('is-sel');
    });
    results.addEventListener('mousedown', e => e.preventDefault());
    q.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); const a = $$('a', results)[sel]; if (a && !results.hidden) a.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); if (q.value) { q.value = ''; syncQ(); results.hidden = true; } else q.blur(); }
    });
  }

  /* ================= home: live GitHub star counts on the project cards ================= */
  const cards = $$('.project[data-repo]');
  if (cards.length) {
    const KEY = 'gh-stars:v1';
    let cache = {};
    try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
    const stars = Object.assign({}, cache.stars);
    const fmt = n => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));
    const show = (card, n) => {
      if (typeof n !== 'number') return;
      const el = $('.p-stars', card);
      $('span', el).textContent = fmt(n);
      el.title = `${n} ${n === 1 ? 'star' : 'stars'} on GitHub`;
      el.hidden = false;
    };
    cards.forEach(c => show(c, stars[c.dataset.repo]));
    if (!(cache.at && Date.now() - cache.at < 6 * 3600e3)) {        // refresh at most every 6 hours (GitHub allows 60 requests/hour)
      Promise.all(cards.map(c => fetch(`https://api.github.com/repos/${c.dataset.repo}`, { headers: { Accept: 'application/vnd.github+json' } })
        .then(r => (r.ok ? r.json() : null)).catch(() => null)))
        .then(rs => {
          rs.forEach((r, i) => { if (r && typeof r.stargazers_count === 'number') { stars[cards[i].dataset.repo] = r.stargazers_count; show(cards[i], r.stargazers_count); } });
          try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), stars })); } catch (e) {}
        });
    }
  }

  /* ================= post page ================= */
  const prose = $('#prose');
  if (prose && $('#toc')) {
    // code blocks: header with the language + copy-to-clipboard
    $$('div.highlight', prose).forEach(h => {
      const m = (h.parentElement.className || '').match(/language-(\S+)/);
      const lang = m && m[1] !== 'plaintext' ? m[1] : '';
      const head = document.createElement('div');
      head.className = 'code-head';
      head.innerHTML = `<span class="lang">${esc(lang)}</span><button type="button" class="copy" aria-label="Copy code to clipboard">${ICON_COPY}<span>Copy</span></button>`;
      h.prepend(head);
      const btn = $('.copy', head);
      let t = 0;
      btn.addEventListener('click', () => {
        const code = $('code', h) || $('pre', h);
        copyText(code.textContent.replace(/\n$/, '')).then(() => {
          btn.classList.add('done'); btn.innerHTML = `${ICON_CHECK}<span>Copied</span>`;
        }, () => {
          btn.innerHTML = `${ICON_COPY}<span>Press Ctrl+C</span>`;
          const r = document.createRange(); r.selectNodeContents(code);
          const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        });
        clearTimeout(t);
        t = setTimeout(() => { btn.classList.remove('done'); btn.innerHTML = `${ICON_COPY}<span>Copy</span>`; }, 1600);
      });
    });
    // wide tables scroll sideways
    $$('table', prose).forEach(t => { const w = document.createElement('div'); w.className = 'table-wrap'; t.replaceWith(w); w.appendChild(t); });
    // images: lazy, and click to view full size
    $$('img', prose).forEach(img => { img.loading = 'lazy'; img.decoding = 'async'; });

    // contents: sticky sidebar on wide screens, sticky bar under the nav on narrow ones
    const heads = $$('h2[id], h3[id]', prose);
    if (heads.length >= 3) {
      let seenH2 = false;   // indent an h3 only once an h2 has appeared (many posts use h3 as their top level)
      const items = heads.map(h => {
        if (h.tagName === 'H2') seenH2 = true;
        return `<li><a class="${h.tagName === 'H3' && seenH2 ? 'l3' : 'l2'}" href="#${esc(h.id)}" data-id="${esc(h.id)}">${esc(h.textContent)}</a></li>`;
      }).join('');
      $('#toc ol').innerHTML = items;
      $('#toc-mini ol').innerHTML = items;
      document.body.classList.remove('no-toc');
    }
    const mini = $('#toc-mini');
    const jump = e => {
      const a = e.target.closest('a[data-id]'); if (!a) return;
      e.preventDefault();
      const h = document.getElementById(a.dataset.id);
      const offset = NAV_H + (getComputedStyle(mini).display !== 'none' ? 44 : 0) + 20;
      mini.open = false;
      if (h) {
        scrollTo({ top: h.getBoundingClientRect().top + scrollY - offset, behavior: smooth() });
        history.replaceState(null, '', '#' + a.dataset.id);
      }
    };
    $('#toc').addEventListener('click', jump);
    mini.addEventListener('click', jump);

    // reading progress (line under the nav) + active heading
    const bar = $('#progress');
    let ticking = false;
    const onScroll = () => {
      ticking = false;
      const r = prose.getBoundingClientRect();
      const total = r.height - innerHeight * 0.6;
      if (bar) bar.style.transform = `scaleX(${total > 0 ? Math.min(1, Math.max(0, (NAV_H - r.top) / total)) : 1})`;
      if (heads.length >= 3) {
        let cur = heads[0];
        for (const h of heads) { if (h.getBoundingClientRect().top <= NAV_H + 110) cur = h; else break; }
        $$('#toc a, #toc-mini a').forEach(a => a.classList.toggle('is-active', a.dataset.id === cur.id));
        $('#toc-cur').textContent = cur.textContent;
      }
    };
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
    addEventListener('resize', onScroll);
    onScroll();

    // copy link
    const copyLink = $('#copy-link');
    if (copyLink) copyLink.addEventListener('click', () => copyText(copyLink.dataset.url).then(() => {
      copyLink.textContent = 'Link copied'; setTimeout(() => (copyLink.textContent = 'Copy link'), 1400);
    }, () => {}));

    // image viewer
    const viewer = $('#viewer'), vimg = $('img', viewer);
    let lastFocus = null;
    prose.addEventListener('click', e => {
      const img = e.target.closest('img'); if (!img || img.closest('a')) return;
      lastFocus = document.activeElement;
      vimg.src = img.currentSrc || img.src;
      viewer.hidden = false;
      requestAnimationFrame(() => viewer.classList.add('open'));
      viewer.focus();
    });
    const closeViewer = () => {
      viewer.classList.remove('open');
      setTimeout(() => { viewer.hidden = true; vimg.removeAttribute('src'); }, 180);
      if (lastFocus) lastFocus.focus();
    };
    viewer.addEventListener('click', closeViewer);
    addEventListener('keydown', e => { if (!viewer.hidden && e.key === 'Escape') closeViewer(); });
  }

  /* ================= tags page ================= */
  const secWrap = $('#tag-sections');
  if (secWrap) {
    // merge tags that differ only in case ("Web" + "web"), keeping the most-used spelling
    const byKey = new Map();
    for (const sec of $$('.tag-sec', secWrap)) {
      const key = sec.dataset.name.trim().toLowerCase();
      const n = $$('li', sec).length;
      const first = byKey.get(key);
      if (!first) { byKey.set(key, { sec, best: n }); continue; }
      const have = new Set($$('a', first.sec).map(a => a.getAttribute('href')));
      const list2 = $('ol', first.sec);
      for (const li of $$('li', sec)) if (!have.has($('a', li).getAttribute('href'))) list2.appendChild(li);
      if (n > first.best) { first.best = n; first.sec.dataset.name = sec.dataset.name; $('.name', first.sec).textContent = sec.dataset.name; }
      sec.remove();
    }
    const tags = [...byKey.values()].map(({ sec }) => {
      const ol = $('ol', sec);
      // newest first within a tag
      $$('li', ol).sort((a, b) => ($('time', b).getAttribute('datetime')).localeCompare($('time', a).getAttribute('datetime'))).forEach(li => ol.appendChild(li));
      const n = $$('li', ol).length;
      $('.n', sec).textContent = `${n} ${n === 1 ? 'post' : 'posts'}`;
      sec.id = tagId(sec.dataset.name);
      return { sec, name: sec.dataset.name, id: sec.id, n };
    });
    const meta = $('#meta');
    if (meta) meta.textContent = `${tags.length} tags · ${POSTS.length || meta.dataset.posts} posts`;

    const side = $('#tag-index'), cloud = $('#tag-cloud-list'), sideBox = $('#side');
    const KEY = 'tags-sort';
    let sort = 'count';
    try { sort = localStorage.getItem(KEY) || 'count'; } catch (e) {}
    let sections = [], activeId = '';
    function render() {
      const list2 = tags.slice().sort(sort === 'az'
        ? (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
        : (a, b) => b.n - a.n || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
      list2.forEach(t => secWrap.appendChild(t.sec));
      side.innerHTML = list2.map(t => `<li><a href="#${encodeURIComponent(t.id)}" data-id="${esc(t.id)}"><span>${esc(t.name)}</span><span class="n">${t.n}</span></a></li>`).join('');
      cloud.innerHTML = list2.map(t => `<a href="#${encodeURIComponent(t.id)}" data-id="${esc(t.id)}">${esc(t.name)}<span class="n">${t.n}</span></a>`).join('');
      $$('.sort button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === sort)));
      sections = list2.map(t => t.sec);
      activeId = '';
      spy();
    }
    function go(id, animate = true) {
      const sec = document.getElementById(id); if (!sec) return;
      scrollTo({ top: sec.getBoundingClientRect().top + scrollY - NAV_H - 24, behavior: animate ? smooth() : 'auto' });
      history.replaceState(null, '', '#' + encodeURIComponent(id));
      sec.classList.remove('flash'); void sec.offsetWidth; sec.classList.add('flash');
      setTimeout(() => sec.classList.remove('flash'), 900);
    }
    const onIndex = e => { const a = e.target.closest('a[data-id]'); if (!a) return; e.preventDefault(); go(a.dataset.id); };
    side.addEventListener('click', onIndex);
    cloud.addEventListener('click', onIndex);
    $$('.sort').forEach(s => s.addEventListener('click', e => {
      const b = e.target.closest('button[data-sort]'); if (!b || b.dataset.sort === sort) return;
      sort = b.dataset.sort; try { localStorage.setItem(KEY, sort); } catch (err) {}
      render();
    }));
    // the index follows the section in view and keeps the active tag visible
    let ticking = false;
    function spy() {
      ticking = false;
      if (!sections.length) return;
      let cur = sections[0];
      for (const s of sections) { if (s.getBoundingClientRect().top <= NAV_H + 110) cur = s; else break; }
      if (cur.id === activeId) return;
      activeId = cur.id;
      $$('a', side).forEach(a => {
        const on = a.dataset.id === activeId;
        a.classList.toggle('is-active', on);
        if (on && sideBox.offsetParent) {
          const r = a.getBoundingClientRect(), br = sideBox.getBoundingClientRect();
          if (r.top < br.top + 40) sideBox.scrollTop -= br.top + 40 - r.top;
          else if (r.bottom > br.bottom - 16) sideBox.scrollTop += r.bottom - br.bottom + 16;
        }
      });
    }
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(spy); } }, { passive: true });
    render();
    const start = decodeURIComponent(location.hash.slice(1));
    if (start) requestAnimationFrame(() => go(tagId(start), false));
  }
})();
