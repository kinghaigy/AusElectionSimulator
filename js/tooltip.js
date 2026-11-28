/* Custom hover tooltips: any element with a data-tip attribute gets an explanatory popup. */
(function () {
  'use strict';
  const tip = document.getElementById('tooltip');
  let current = null;
  let showTimer = null;

  function place(target) {
    const r = target.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    let top = r.bottom + 10;
    if (top + t.height > window.innerHeight - 8) top = r.top - t.height - 10;
    let left = r.left + r.width / 2 - t.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - t.width - 8));
    tip.style.top = Math.max(8, top) + 'px';
    tip.style.left = left + 'px';
  }

  function show(target) {
    const text = target.getAttribute('data-tip');
    if (!text) return;
    tip.innerHTML = '';
    const title = target.getAttribute('data-tip-title');
    if (title) {
      const h = document.createElement('strong');
      h.textContent = title;
      tip.appendChild(h);
    }
    text.split('\n').forEach((line) => {
      const p = document.createElement('div');
      p.textContent = line;
      tip.appendChild(p);
    });
    tip.classList.add('visible');
    place(target);
  }

  function hide() {
    clearTimeout(showTimer);
    current = null;
    tip.classList.remove('visible');
  }

  document.addEventListener('mouseover', (e) => {
    const target = e.target.closest('[data-tip]');
    if (target === current) return;
    hide();
    if (!target) return;
    current = target;
    showTimer = setTimeout(() => current === target && show(target), 280);
  });
  document.addEventListener('mousedown', hide);
  document.addEventListener('dragstart', hide);
  window.addEventListener('scroll', hide, true);
})();
