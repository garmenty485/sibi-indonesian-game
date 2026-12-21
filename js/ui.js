(function (global) {
  let _t = {};
  function setI18n(d) { _t = d || {}; }
  function tr(key, vars) {
    let s = _t[key] || key;
    if (vars) Object.keys(vars).forEach((k) => { s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), vars[k]); });
    return s;
  }
  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function btn(label, cls, onClick) {
    const b = el('button', 'btn ' + (cls || ''));
    b.type = 'button';
    b.textContent = label;
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  function headerBar(title, onBack, extraActions) {
    const bar = el('div', 'top-bar');
    if (onBack) bar.appendChild(btn('←', 'btn btn-ghost btn-round', onBack));
    const h = el('span', 'top-title'); h.textContent = title;
    bar.appendChild(h);
    if (extraActions) { const a = el('div', 'top-actions'); extraActions.forEach((x) => a.appendChild(x)); bar.appendChild(a); }
    return bar;
  }
  function starRow(n) {
    const r = el('div', 'stars-row');
    for (let i = 0; i < 3; i++) {
      const s = el('span', 'star ' + (i < n ? 'filled' : 'empty'));
      s.textContent = i < n ? '★' : '☆';
      r.appendChild(s);
    }
    return r;
  }

  let _toastNode = null;
  let _toastTimer = null;
  function toast(msg, ms) {
    if (!_toastNode) {
      _toastNode = el('div', 'toast');
      document.body.appendChild(_toastNode);
    }
    clearTimeout(_toastTimer);
    _toastNode.textContent = msg;
    _toastNode.classList.add('show');
    _toastTimer = setTimeout(() => _toastNode.classList.remove('show'), ms || 2200);
  }

  const PARTICLE_COLORS = ['#f5a623','#e85d4c','#1a9b8f','#22c55e','#7c3aed','#ec4899'];
  function burstParticles(x, y, count) {
    const n = count || 8;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('div');
      p.className = 'particle';
      const angle = (i / n) * 2 * Math.PI + Math.random() * 0.5;
      const dist = 40 + Math.random() * 50;
      p.style.cssText = `left:${x}px;top:${y}px;background:${PARTICLE_COLORS[i % PARTICLE_COLORS.length]};--dx:${Math.cos(angle)*dist}px;--dy:${Math.sin(angle)*dist}px;--dur:${0.5+Math.random()*0.3}s`;
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 1100);
    }
  }

  function showCombo(n) {
    const old = document.querySelector('.combo-popup');
    if (old) old.remove();
    const p = el('div', 'combo-popup' + (n >= 5 ? ' fever' : ''));
    p.textContent = n >= 5 ? '🔥 FEVER!' : `${n}× 連擊！`;
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 1600);
    SibiAudio.sfx[n >= 5 ? 'fever' : 'combo']();
  }

  function fullscreenBtn() {
    const b = btn('⛶', 'btn btn-ghost btn-round');
    b.title = '全螢幕';
    b.addEventListener('click', () => {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen).call(document.documentElement).catch(() => {
          // iOS Safari: show "Add to Home Screen" tooltip
          const tip = el('div', 'fs-tooltip'); tip.textContent = '📲 加入主畫面即可全螢幕';
          document.body.appendChild(tip);
          setTimeout(() => tip.remove(), 4200);
        });
      } else {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document).catch(() => {});
      }
    });
    return b;
  }

  function muteBtn() {
    const b = btn('🔊', 'btn btn-ghost btn-round');
    b.title = '靜音';
    b.addEventListener('click', () => {
      const m = SibiAudio.toggleMute();
      b.textContent = m ? '🔇' : '🔊';
    });
    return b;
  }

  global.SibiUI = { setI18n, tr, el, btn, headerBar, starRow, toast, burstParticles, showCombo, fullscreenBtn, muteBtn };
})(window);