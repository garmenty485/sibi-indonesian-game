(function (global) {
  const { el, btn, tr, headerBar, toast, starRow, fullscreenBtn, muteBtn } = SibiUI;

  let manifest = null;
  let gradeCache = {};
  let state = SibiProgress.load();
  let _orderedKeys = [];

  const app = () => document.getElementById('app');

  async function loadJson(p) {
    const r = await fetch(p);
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + p);
    return r.json();
  }

  async function init() {
    const i18n = await loadJson('./i18n/zh-Hant.json');
    SibiUI.setI18n(i18n);
    manifest = await loadJson('./data/manifest.json');
    SibiSpeech.ensureVoices();
    _bindUnlock();
    renderHome();
  }

  function _bindUnlock() {
    const once = () => {
      SibiSpeech.unlockAudio();
      SibiAudio._unlock();
      document.removeEventListener('touchstart', once, true);
      document.removeEventListener('click', once, true);
    };
    document.addEventListener('touchstart', once, { capture: true, passive: true });
    document.addEventListener('click', once, { capture: true });
  }

  async function loadGrade(n) {
    if (gradeCache[n]) return gradeCache[n];
    const entry = manifest.grades.find((g) => g.grade === n);
    gradeCache[n] = await loadJson('./data/' + entry.file);
    return gradeCache[n];
  }

  async function ensureAll() {
    await Promise.all(manifest.grades.map((g) => loadGrade(g.grade)));
    _orderedKeys = [];
    for (const g of manifest.grades) {
      const gd = gradeCache[g.grade];
      for (const bab of gd.babs) {
        if (bab.sections) {
          bab.sections.forEach((s) => _orderedKeys.push(`${bab.id}-${s.code}`));
        }
        _orderedKeys.push(bab.id);
      }
    }
  }

  function clear() { app().innerHTML = ''; }

  /* ── Home Screen ──────────────────────────────────────── */
  function renderHome() {
    clear();
    const shell = el('div', 'home-screen');
    const topBar = el('div', 'top-bar');
    const titleH = el('span', 'top-title'); titleH.textContent = tr('appTitle');
    topBar.appendChild(titleH);
    const acts = el('div', 'top-actions');
    acts.appendChild(muteBtn()); acts.appendChild(fullscreenBtn());
    topBar.appendChild(acts);
    shell.appendChild(topBar);

    const hero = el('div', 'home-hero');
    const h1 = el('h1'); h1.textContent = tr('appTitle'); hero.appendChild(h1);
    const sub = el('p'); sub.textContent = tr('appSubtitle'); hero.appendChild(sub);
    shell.appendChild(hero);

    state = SibiProgress.load();
    const stats = el('div', 'home-stats');
    stats.appendChild(el('span', 'stat-pill', `${tr('xp')}: ${state.xp}`));
    stats.appendChild(el('span', 'stat-pill', `${tr('masteredWords')}: ${state.masteredWords.length}`));
    shell.appendChild(stats);

    const scroll = el('div', 'screen-scroll');
    const grid = el('div', 'grade-grid');

    manifest.grades.forEach((g) => {
      const card = el('button', 'grade-card');
      card.type = 'button';
      card.innerHTML = `<span class="grade-num">${tr('gradeLabel', { n: String(g.grade) })}</span><span class="grade-book">${g.bookTitle}</span><span class="grade-meta">${g.babCount} Bab</span>`;
      card.addEventListener('click', async () => {
        await loadGrade(g.grade);
        await ensureAll();
        renderGradeMap(g.grade);
      });
      grid.appendChild(card);
    });

    (manifest.futureGrades || []).forEach((f) => {
      const card = el('div', 'grade-card locked');
      card.innerHTML = `<span class="grade-num">${tr('gradeLabel', { n: String(f.grade) })}</span><span class="grade-book">${f.book}</span><span class="badge-soon">${tr('comingSoon')}</span>`;
      grid.appendChild(card);
    });
    scroll.appendChild(grid);

    const sp = el('div', 'settings-panel');
    const lbl = el('label', 'toggle-row');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = state.settings.unlockAll;
    cb.addEventListener('change', () => {
      state.settings.unlockAll = cb.checked;
      SibiProgress.save(state);
      toast(cb.checked ? tr('freeJump') : tr('recommendedPath'));
    });
    lbl.appendChild(cb); lbl.appendChild(document.createTextNode(' ' + tr('unlockAll')));
    sp.appendChild(lbl);
    sp.appendChild(btn(tr('resetProgress'), 'btn-ghost', () => {
      if (confirm(tr('confirmReset'))) { state = SibiProgress.resetAll(); renderHome(); }
    }));
    scroll.appendChild(sp);
    shell.appendChild(scroll);
    app().appendChild(shell);
  }

  /* ── Grade Map ────────────────────────────────────────── */
  function renderGradeMap(gradeNum) {
    clear();
    const gd = gradeCache[gradeNum];
    const shell = el('div', 'lesson-screen');
    shell.appendChild(headerBar(tr('gradeLabel', { n: String(gradeNum) }) + '  ' + gd.book.title, renderHome, [muteBtn(), fullscreenBtn()]));

    const scroll = el('div', 'screen-scroll');
    const list = el('div', 'lesson-list');

    gd.babs.forEach((bab) => {
      const row = el('div', 'lesson-row');
      const head = el('div', 'lesson-head');
      head.innerHTML = `<strong>${gradeNum}-${bab.bab} ${bab.title}</strong><span>${bab.titleZh}</span>`;
      head.appendChild(starRow(SibiProgress.lessonStars(state, bab.id)));
      row.appendChild(head);

      const unlocked = SibiProgress.isLessonUnlocked(state, bab.id, _orderedKeys);
      const startBtn = btn(unlocked ? tr('startLesson') : '🔒 ' + tr('locked'), 'btn-primary', () => {
        if (unlocked) startLesson(bab, null, bab.id);
      });
      if (!unlocked) startBtn.disabled = true;
      const br = el('div', 'btn-row'); br.appendChild(startBtn);
      row.appendChild(br);

      if (bab.sections) {
        const tags = el('div', 'section-tags');
        bab.sections.forEach((sec) => {
          const key = `${bab.id}-${sec.code}`;
          const su = state.settings.unlockAll || unlocked;
          const t = btn(`${sec.code}. ${sec.titleZh}`, 'section-tag' + (su ? '' : ' locked'), () => {
            if (su) startLesson(bab, sec.code, key);
          });
          if (!su) t.disabled = true;
          tags.appendChild(t);
        });
        row.appendChild(tags);
      }
      list.appendChild(row);
    });
    scroll.appendChild(list);
    shell.appendChild(scroll);
    app().appendChild(shell);
  }

  /* ── Lesson Flow ──────────────────────────────────────── */
  function startLesson(bab, sectionCode, lessonKey) {
    clear();
    const ctx = { bab, sectionCode, lessonKey, state };
    const shell = el('div', 'home-screen'); // dark background base

    const topBar = headerBar(`${bab.grade}-${bab.bab} ${bab.title}`, () => renderGradeMap(bab.grade), [muteBtn(), fullscreenBtn()]);
    shell.appendChild(topBar);

    const stepper = el('div', 'stepper');
    const labels = [tr('stageAssembly'), tr('stageDialogue'), tr('stageSpeakBoss')];

    const hud = el('div', 'game-hud');
    const heartsEl = el('span', 'hearts', '❤️❤️❤️');
    const comboEl = el('span', 'hud-combo', '🔥 0×');
    const xpWrap = el('div', 'hud-xp-wrap');
    const xpFill = el('div', 'hud-xp-fill');
    xpFill.style.width = '0%';
    xpWrap.appendChild(xpFill);
    hud.appendChild(heartsEl); hud.appendChild(comboEl); hud.appendChild(xpWrap);

    const stageHost = el('div', 'stage-host');

    shell.appendChild(stepper);
    shell.appendChild(hud);
    shell.appendChild(stageHost);
    app().appendChild(shell);

    // Shared game state passed to stages
    const gs = { hearts: 3, combo: 0, xp: 0 };

    function updateHud() {
      heartsEl.textContent = '❤️'.repeat(gs.hearts) + '🖤'.repeat(Math.max(0, 3 - gs.hearts));
      comboEl.textContent = `🔥 ${gs.combo}×`;
      comboEl.classList.toggle('visible', gs.combo >= 2);
      xpFill.style.width = Math.min(100, gs.xp * 2) + '%';
    }

    ctx.gs = gs;
    ctx.updateHud = updateHud;

    let stage = 0;
    function paintStepper() {
      stepper.innerHTML = '';
      labels.forEach((l, i) => {
        const p = el('span', 'step-pill' + (i === stage ? ' active' : i < stage ? ' done' : ''));
        p.textContent = l; stepper.appendChild(p);
      });
    }

    function runStage() {
      stageHost.innerHTML = '';
      paintStepper();
      if (stage === 0) {
        SibiStages.renderAssembly(stageHost, ctx, () => { stage = 1; runStage(); });
      } else if (stage === 1) {
        SibiStages.renderDialogue(stageHost, ctx, () => { stage = 2; runStage(); });
      } else {
        SibiStages.renderSentenceBoss(stageHost, ctx, (result) => renderResult(bab, lessonKey, result));
      }
    }
    runStage();
  }

  /* ── Result Screen ────────────────────────────────────── */
  function renderResult(bab, lessonKey, result) {
    clear();
    state = SibiProgress.setLessonStars(state, lessonKey, result.stars);
    const shell = el('div', 'result-screen');
    const title = el('div', 'result-title'); title.textContent = tr('lessonComplete');
    const stars = el('div', 'result-stars');
    stars.textContent = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
    const xp = el('div', 'result-xp'); xp.textContent = `+${result.xp || 0} XP  ·  ${tr('earnedStars', { n: result.stars })}`;
    const row = el('div', 'result-btn-row');
    row.appendChild(btn(tr('home'), 'btn-ghost', renderHome));
    row.appendChild(btn(tr('continue'), 'btn-primary', () => renderGradeMap(bab.grade)));
    shell.appendChild(title); shell.appendChild(stars); shell.appendChild(xp); shell.appendChild(row);
    app().appendChild(shell);
    SibiAudio.sfx.victory();
    // confetti
    setTimeout(() => { for (let i = 0; i < 4; i++) setTimeout(() => SibiUI.burstParticles(Math.random() * window.innerWidth, Math.random() * window.innerHeight * 0.5, 10), i * 180); }, 100);
  }

  global.SibiEngine = { init };
})(window);