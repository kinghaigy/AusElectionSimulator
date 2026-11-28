/* Shared helpers used by the setup screen, the count playback and history. */
(function (root) {
  'use strict';
  const E = root.AESEngine;

  const COLORS = {
    red: '#e5484d',
    blue: '#3b82f6',
    green: '#30a46c',
    orange: '#f5a524',
    other: '#8b93a1',
  };

  let aliases = { red: 'Red', blue: 'Blue', green: 'Green', orange: 'Orange', other: 'Other' };

  const nf = new Intl.NumberFormat('en-AU');

  const U = {
    COLORS,
    setAliases(a) {
      aliases = { ...aliases, ...a };
    },
    getAliases() {
      return { ...aliases };
    },
    name(id, override) {
      return (override && override[id]) || aliases[id] || id;
    },
    color(id) {
      return COLORS[id] || '#888';
    },
    num(n) {
      return nf.format(Math.round(n));
    },
    pct(n, dp = 1) {
      return (Number.isFinite(n) ? n : 0).toFixed(dp) + '%';
    },
    el(tag, attrs, ...children) {
      const node = document.createElement(tag);
      if (attrs) {
        for (const [k, v] of Object.entries(attrs)) {
          if (v == null || v === false) continue;
          if (k === 'class') node.className = v;
          else if (k === 'style' && typeof v === 'object') {
            for (const [prop, val] of Object.entries(v)) {
              if (prop.startsWith('--')) node.style.setProperty(prop, val);
              else node.style[prop] = val;
            }
          }
          else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
          else if (k === 'text') node.textContent = v;
          else if (k === 'html') node.innerHTML = v;
          else node.setAttribute(k, v === true ? '' : v);
        }
      }
      for (const c of children.flat()) {
        if (c == null || c === false) continue;
        node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      }
      return node;
    },
    chip(id, override) {
      return U.el('span', { class: 'chip', style: { '--c': COLORS[id] }, 'aria-hidden': 'true' });
    },
    // Background style for a vote segment: solid when the voter followed a card, striped when random.
    segmentBackground(origin, obedient) {
      const c = COLORS[origin];
      if (obedient) return c;
      return `repeating-linear-gradient(-45deg, ${c} 0 6px, color-mix(in srgb, ${c} 55%, #0b1020) 6px 10px)`;
    },
    toast(msg, kind) {
      const t = document.getElementById('toast');
      t.textContent = msg;
      t.className = 'toast visible ' + (kind || '');
      clearTimeout(U._toastTimer);
      U._toastTimer = setTimeout(() => (t.className = 'toast'), 2600);
    },
    sleep(ms) {
      return new Promise((r) => setTimeout(r, ms));
    },
    formatDate(ts) {
      const d = new Date(ts);
      return d.toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    },
    PARTY_IDS: E.PARTY_IDS,
    ALL_IDS: E.ALL_IDS,
    OTHER: E.OTHER,
  };

  root.AESUtil = U;
})(window);
