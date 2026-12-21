(function (global) {
  const { el, btn, tr, burstParticles, showCombo, toast } = SibiUI;

  /* ════════════════════════════════════════════════════════
     Helpers
     ════════════════════════════════════════════════════════ */
  function seededShuffle(arr, seed) {
    const a = arr.slice();
    let s = Math.abs(seed || 1) || 1;
    for (let i = a.length - 1; i > 0; i--) {
      s = (s * 9301 + 49297) % 233280;
      const j = Math.floor((s / 233280) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function escReg(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /**
   * Split a sentence into clean word tokens for assembly tiles.
   * Strips sentence-final punctuation and leading/trailing commas per word.
   * Returns 2–10 tokens; empty tokens discarded.
   */
  function tokenize(text) {
    return text
      .replace(/[.!?]\s*$/, '')
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(/^[,;:""'"(]+|[,;:""'"')]+$/g, '').trim())
      .filter(Boolean);
  }

  /* ════════════════════════════════════════════════════════
     Question generators (also exported for validate script)
     ════════════════════════════════════════════════════════ */

  /** Stage 1 — Sentence Assembly puzzles */
  function buildAssemblyPuzzles(bab, count) {
    const all = (bab.sentences || []);
    const seed = (bab.id || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0) * 7 + 3;
    // Prefer shorter sentences (2–9 tokens) so tiles fit on screen, fall back to any
    const eligible = all.filter((s) => {
      const t = tokenize(s.id);
      return t.length >= 2 && t.length <= 10;
    });
    const pool = eligible.length ? eligible : all.filter((s) => tokenize(s.id).length >= 2);
    if (!pool.length) return [];
    return seededShuffle(pool, seed).slice(0, count || 3).map((s) => {
      const words = tokenize(s.id);
      return {
        sentence: s.id,
        zh: s.zh,
        syllables: s.syllables || '',
        words,
        tiles: seededShuffle(words, seed + words.length),
      };
    });
  }

  /** Stage 2 — Dialogue/Comprehension questions */
  function buildDialogueRound(bab) {
    const sentences = bab.sentences || [];
    const vocab = bab.vocabulary || [];
    const lf = (bab.languageFocus || []).join(' ').toLowerCase();
    const seed = (bab.id || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0) * 11 + 5;

    const questions = [];

    // ── Listen & choose sentence (need ≥ 2 sentences) ──
    const basePool = seededShuffle(sentences, seed);
    basePool.slice(0, 4).forEach((s, i) => {
      const decoys = sentences.filter((x) => x.id !== s.id);
      if (!decoys.length) return; // skip if only 1 sentence (never happens with real data)
      const opts = seededShuffle([s, ...decoys], seed + i).slice(0, 4);
      // guarantee target included
      if (!opts.find((o) => o.id === s.id)) opts[0] = s;
      questions.push({
        type: 'listen-choose',
        prompt: s.zh,
        audio: s.id,
        options: seededShuffle(opts, seed + i * 7).map((o) => o.id),
        correct: s.id,
      });
    });

    // ── Grammar / Language-Focus challenge ──
    const grammarQ = buildGrammarQ(bab, lf, sentences, vocab, seed);
    if (grammarQ) questions.push(grammarQ);

    return questions.slice(0, 5).filter(
      (q) =>
        q.prompt?.trim() &&
        Array.isArray(q.options) &&
        q.options.length >= 2 &&
        q.options.every((o) => o?.trim()) &&
        q.options.includes(q.correct)
    );
  }

  function buildGrammarQ(bab, lf, sentences, vocab, seed) {
    // ── Active / passive ──
    if (lf.includes('aktif') && lf.includes('pasif')) {
      const passiveSent = sentences.find((s) => /\bdi[a-zA-Z]{2,}/.test(s.id));
      const activeSent = sentences.find((s) => /\bme[a-zA-Z]{2,}/.test(s.id) && s !== passiveSent);
      if (passiveSent && activeSent) {
        const decoys = sentences.filter((s) => s !== passiveSent && s !== activeSent).slice(0, 2);
        const opts = seededShuffle([passiveSent, activeSent, ...decoys], seed + 88).slice(0, 4);
        if (!opts.find((o) => o.id === passiveSent.id)) opts[0] = passiveSent;
        return {
          type: 'grammar',
          tip: bab.languageFocus.find((f) => f.includes('aktif') || f.includes('pasif')) || '',
          prompt: '下列哪句是被動句（kalimat pasif）？',
          audio: passiveSent.id,
          options: seededShuffle(opts, seed + 90).map((o) => o.id),
          correct: passiveSent.id,
        };
      }
    }

    // ── Punctuation: question mark / exclamation ──
    if (lf.includes('tanda seru') || lf.includes('tanda tanya') || lf.includes('?') || lf.includes('!')) {
      const qSents = sentences.filter((s) => s.id.includes('?'));
      const others = sentences.filter((s) => !s.id.includes('?'));
      if (qSents.length && others.length >= 1) {
        const target = qSents[0];
        const decoys = seededShuffle(others, seed + 55).slice(0, 3);
        const opts = seededShuffle([target, ...decoys], seed + 56).slice(0, 4);
        if (!opts.find((o) => o.id === target.id)) opts[0] = target;
        return {
          type: 'grammar',
          tip: bab.languageFocus.find((f) => f.includes('?') || f.includes('tanda')) || '',
          prompt: '下列哪句是疑問句（Kalimat Tanya，以 ? 結尾）？',
          audio: target.id,
          options: seededShuffle(opts, seed + 57).map((o) => o.id),
          correct: target.id,
        };
      }
    }

    // ── Kata ajaib / polite expressions ──
    if (lf.includes('ajaib') || lf.includes('tolong') || lf.includes('terima kasih')) {
      const kw = ['tolong', 'terima kasih', 'maaf', 'permisi', 'silakan'];
      const v = vocab.find((x) => kw.includes(x.id.toLowerCase()));
      if (v) {
        const distractors = seededShuffle(
          vocab.filter((x) => !kw.includes(x.id.toLowerCase())),
          seed + 33
        ).slice(0, 3);
        const opts = seededShuffle([v.id, ...distractors.map((d) => d.id)], seed + 34);
        if (!opts.includes(v.id)) opts[0] = v.id;
        return {
          type: 'grammar',
          tip: bab.languageFocus.find((f) => f.includes('ajaib') || f.includes('tolong')) || '',
          prompt: `「${v.zh}」印尼語怎麼說？`,
          audio: v.id,
          options: opts.slice(0, 4),
          correct: v.id,
        };
      }
    }

    // ── SPO sentence structure ──
    if (lf.includes('s-p-o') || lf.includes('subjek') || lf.includes('predikat')) {
      if (sentences.length >= 3) {
        const target = sentences[0];
        const decoys = sentences.slice(1, 4);
        const opts = seededShuffle([target, ...decoys], seed + 77).map((o) => o.id).slice(0, 4);
        if (!opts.includes(target.id)) opts[0] = target.id;
        return {
          type: 'grammar',
          tip: bab.languageFocus.find((f) => f.includes('S-P') || f.includes('subjek')) || '',
          prompt: '下列哪句符合 S（主詞）–P（謂語）–O（受詞）結構？',
          audio: target.id,
          options: seededShuffle(opts, seed + 78),
          correct: target.id,
        };
      }
    }

    return null; // no grammar question matched
  }

  /** Stage 3 — Full sentence boss targets (sentences, not single words!) */
  function buildBossTargets(bab) {
    const sentences = bab.sentences || [];
    if (!sentences.length) return [];
    // Prefer shorter sentences (≤8 words) for pronunciation practice
    const short = sentences.filter((s) => s.id.split(/\s+/).length <= 8);
    const pool = short.length >= 2 ? short : sentences;
    return pool.slice(0, 3).filter((s) => s.id?.trim() && s.zh?.trim());
  }

  /* ════════════════════════════════════════════════════════
     Gloss popup (vocabulary lookup on tile tap)
     ════════════════════════════════════════════════════════ */
  function showGloss(anchorEl, word, bab) {
    document.querySelectorAll('.gloss-popup').forEach((p) => p.remove());
    const clean = word.replace(/[.!?,;:"""''()]/g, '').toLowerCase();
    const v =
      (bab.vocabulary || []).find((x) => x.id.toLowerCase() === clean) ||
      (bab.vocabulary || []).find((x) => clean.includes(x.id.toLowerCase()) && x.id.length > 2);

    const popup = el('div', 'gloss-popup');
    popup.innerHTML = `<div class="g-word">${word}</div>${
      v
        ? `<div class="g-syl">${v.syllables || ''}</div><div class="g-zh">${v.zh}</div>`
        : '<div class="g-zh">（點其他詞查意思）</div>'
    }`;

    // Position near anchor
    const rect = anchorEl.getBoundingClientRect();
    const top = Math.max(60, rect.top - 90);
    const left = Math.max(8, Math.min(window.innerWidth - 240, rect.left - 10));
    popup.style.top = top + 'px';
    popup.style.left = left + 'px';
    document.body.appendChild(popup);

    if (v) SibiSpeech.speak(v.id, 1.0);

    const dismiss = (e) => {
      if (!popup.contains(e.target)) {
        popup.remove();
        document.removeEventListener('click', dismiss, true);
        document.removeEventListener('touchstart', dismiss, true);
      }
    };
    setTimeout(() => {
      document.addEventListener('click', dismiss, { capture: true });
      document.addEventListener('touchstart', dismiss, { capture: true });
    }, 60);
  }

  /* ════════════════════════════════════════════════════════
     Stage 1: 組句闖關 — Sentence Assembly
     ════════════════════════════════════════════════════════ */
  function renderAssembly(container, ctx, onDone) {
    const { bab, lessonKey, gs, updateHud } = ctx;
    const seed = lessonKey.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    const puzzles = buildAssemblyPuzzles(bab, 3);

    // ─── Vocab intro phase ───────────────────────────────
    const vocabPreview = (bab.vocabulary || []).slice(0, 4);
    const introWrap = el('div', 'vocab-intro');

    const introTitle = el('div', 'vocab-intro-title');
    introTitle.textContent = `${bab.bab}. ${bab.title}  ·  ${tr('vocabIntroTitle')}`;
    introWrap.appendChild(introTitle);

    const vcards = el('div', 'vocab-cards');
    vocabPreview.forEach((v) => {
      const card = el('div', 'vocab-preview-card');
      const idEl = el('div', 'vpc-id'); idEl.textContent = v.id;
      const sylEl = el('div', 'vpc-syl'); sylEl.textContent = v.syllables || '';
      const zhEl = el('div', 'vpc-zh'); zhEl.textContent = v.zh || '';
      card.appendChild(idEl); card.appendChild(sylEl); card.appendChild(zhEl);
      card.addEventListener('click', () => SibiSpeech.speak(v.id, 1.0));
      vcards.appendChild(card);
    });
    introWrap.appendChild(vcards);

    const introBottom = el('div', 'vocab-intro-bottom');
    introBottom.appendChild(btn(tr('skipPrep'), 'btn-ghost', startPuzzles));
    introBottom.appendChild(btn(tr('startRound'), 'btn-primary', startPuzzles));
    introWrap.appendChild(introBottom);
    container.appendChild(introWrap);

    // ─── Puzzle phase ────────────────────────────────────
    let pi = 0;
    let selected = [];
    let revealTimeout = null;

    function startPuzzles() {
      if (!puzzles.length) { onDone(); return; }
      introWrap.remove();
      showPuzzle();
    }

    function showPuzzle() {
      container.innerHTML = '';
      if (pi >= puzzles.length) { onDone(); return; }
      const puzzle = puzzles[pi];
      selected = [];

      const wrap = el('div', 'assembly-screen');
      const top = el('div', 'assembly-top');

      const counter = el('div', 'puzzle-counter');
      counter.textContent = `${tr('stageAssembly')}  ${pi + 1} / ${puzzles.length}`;
      top.appendChild(counter);

      const hint = el('div', 'assembly-hint'); hint.textContent = tr('assembleInstruction');
      top.appendChild(hint);

      const zhEl = el('div', 'assembly-zh'); zhEl.textContent = puzzle.zh;
      top.appendChild(zhEl);

      const audioRow = el('div', 'assembly-audio-row');
      audioRow.appendChild(btn('🔊 ' + tr('normalAudio'), 'btn-secondary', () => SibiSpeech.speak(puzzle.sentence, 1.0, puzzle.syllables)));
      audioRow.appendChild(btn('🐢 ' + tr('slowAudio'), 'btn-ghost', () => SibiSpeech.speak(puzzle.sentence, 0.7, puzzle.syllables)));
      top.appendChild(audioRow);
      wrap.appendChild(top);

      // Answer slots
      const answerRow = el('div', 'answer-row');
      puzzle.words.forEach((_, i) => {
        const slot = el('div', 'word-slot'); slot.dataset.idx = String(i); slot.textContent = '…';
        answerRow.appendChild(slot);
      });
      wrap.appendChild(answerRow);

      // Tile bank
      const tileBank = el('div', 'tile-bank');
      puzzle.tiles.forEach((word) => {
        const tile = el('button', 'word-tile');
        tile.type = 'button';
        tile.textContent = word;
        tile.dataset.word = word;
        tile.addEventListener('click', () => onTileTap(tile, word, puzzle, answerRow, tileBank));
        // Long-press or second tap for gloss
        let tapCount = 0;
        tile.addEventListener('click', () => {
          tapCount++;
          if (tapCount > 1) { showGloss(tile, word, bab); tapCount = 0; }
          setTimeout(() => { tapCount = 0; }, 500);
        });
        tileBank.appendChild(tile);
      });
      wrap.appendChild(tileBank);

      wrap.appendChild(el('div', 'assembly-bottom'));
      container.appendChild(wrap);
    }

    function onTileTap(tile, word, puzzle, answerRow, tileBank) {
      if (tile.classList.contains('used')) return;
      SibiAudio.sfx.pop();
      const nextIdx = selected.length;
      const expected = puzzle.words[nextIdx];

      if (word === expected) {
        // Correct!
        tile.classList.add('used');
        selected.push(word);
        const slot = answerRow.querySelector(`[data-idx="${nextIdx}"]`);
        if (slot) { slot.textContent = word; slot.classList.add('filled'); }

        if (selected.length === puzzle.words.length) {
          // Puzzle complete
          clearTimeout(revealTimeout);
          SibiAudio.sfx.correct();
          gs.combo++;
          gs.xp += (gs.combo >= 5 ? 5 : 3);
          if (gs.combo >= 2) showCombo(gs.combo);
          if (updateHud) updateHud();

          const rect = answerRow.getBoundingClientRect();
          burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, 10);

          // Show reveal banner + play sentence
          const banner = el('div', 'reveal-banner');
          banner.textContent = `✅ ${puzzle.sentence}`;
          const container2 = tileBank.closest('.assembly-screen');
          if (container2) container2.insertBefore(banner, tileBank);
          SibiSpeech.speak(puzzle.sentence, 1.0, puzzle.syllables);
          SibiProgress.addMasteredWord(ctx.state, puzzle.sentence.split(' ')[0]);

          revealTimeout = setTimeout(() => { pi++; showPuzzle(); }, 1800);
        }
      } else {
        // Wrong tile
        SibiAudio.sfx.miss();
        gs.combo = 0;
        gs.hearts = Math.max(0, gs.hearts - 1);
        if (updateHud) updateHud();
        // Flash tile red
        tile.style.background = 'rgba(239,68,68,.5)';
        tile.style.borderColor = 'var(--red)';
        setTimeout(() => { tile.style.background = ''; tile.style.borderColor = ''; }, 500);
        // Reset placed tiles
        selected = [];
        answerRow.querySelectorAll('.word-slot').forEach((s) => { s.textContent = '…'; s.classList.remove('filled'); });
        tileBank.querySelectorAll('.word-tile').forEach((t) => t.classList.remove('used'));
      }
    }
  }

  /* ════════════════════════════════════════════════════════
     Stage 2: 情境對話 — Contextual Dialogue
     ════════════════════════════════════════════════════════ */
  function renderDialogue(container, ctx, onDone) {
    const { bab, lessonKey, gs, updateHud } = ctx;
    const seed = lessonKey.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    const questions = buildDialogueRound(bab);
    if (!questions.length) { onDone(); return; }

    let qi = 0;
    let answered = false;

    const wrap = el('div', 'dialogue-screen');

    // Language Focus tip
    if (bab.languageFocus && bab.languageFocus.length) {
      const tip = el('div', 'focus-tip');
      tip.innerHTML = `<strong>📌 ${tr('languageFocusTip')}</strong>${bab.languageFocus.slice(0, 2).join('；')}`;
      wrap.appendChild(tip);
    }

    const qArea = el('div', 'dialogue-q-area');
    const prompt = el('div', 'dial-prompt');
    const audioRow = el('div', 'dial-audio-row');
    const grammarTip = el('div', 'grammar-tip');
    grammarTip.style.display = 'none';
    const choices = el('div', 'dial-choices');
    qArea.appendChild(prompt); qArea.appendChild(audioRow); qArea.appendChild(grammarTip); qArea.appendChild(choices);
    wrap.appendChild(qArea);

    const dots = el('div', 'dial-progress');
    questions.forEach(() => dots.appendChild(el('div', 'adv-dot')));
    wrap.appendChild(dots);

    const bottom = el('div', 'dial-bottom');
    wrap.appendChild(bottom);
    container.appendChild(wrap);

    function updateDots() {
      dots.querySelectorAll('.adv-dot').forEach((d, i) => {
        d.className = 'adv-dot' + (i < qi ? ' done' : i === qi ? ' current' : '');
      });
    }

    function showQ() {
      if (qi >= questions.length) { onDone(); return; }
      answered = false;
      const q = questions[qi];
      updateDots();

      prompt.textContent = q.type === 'listen-choose' ? q.prompt : q.prompt;
      audioRow.innerHTML = '';
      audioRow.appendChild(btn('🔊 ' + tr('playAudio'), 'btn-secondary', () => SibiSpeech.speak(q.audio || (q.options[0]), 1.0)));

      if (q.type === 'grammar' && q.tip) {
        grammarTip.textContent = '💡 ' + q.tip;
        grammarTip.style.display = '';
      } else {
        grammarTip.style.display = 'none';
      }

      choices.innerHTML = '';
      q.options.forEach((opt) => {
        const c = btn(opt.length > 60 ? opt.slice(0, 58) + '…' : opt, 'dial-choice');
        c.title = opt; // show full text on hover/long-press
        c.addEventListener('click', () => {
          if (answered) return;
          answered = true;
          choices.querySelectorAll('.dial-choice').forEach((b) => (b.disabled = true));
          const isCorrect = opt === q.correct;
          c.classList.add(isCorrect ? 'correct' : 'wrong');
          if (!isCorrect) {
            choices.querySelectorAll('.dial-choice').forEach((b2) => {
              if (b2.title === q.correct) b2.classList.add('correct');
            });
          }

          if (isCorrect) {
            SibiAudio.sfx.correct();
            gs.combo++;
            gs.xp += gs.combo >= 5 ? 4 : 2;
            if (gs.combo >= 2) showCombo(gs.combo);
            const r = c.getBoundingClientRect();
            burstParticles(r.left + r.width / 2, r.top + r.height / 2, 8);
          } else {
            SibiAudio.sfx.miss();
            gs.combo = 0;
            gs.hearts = Math.max(0, gs.hearts - 1);
          }
          if (updateHud) updateHud();
          // Always play the correct sentence after answering
          setTimeout(() => SibiSpeech.speak(q.correct, 0.9), 350);
          setTimeout(() => { qi++; showQ(); }, isCorrect ? 1000 : 1400);
        });
        choices.appendChild(c);
      });

      // Auto-play audio for listen-choose
      if (q.type === 'listen-choose') setTimeout(() => SibiSpeech.speak(q.audio, 1.0), 400);
    }

    setTimeout(showQ, 100);
  }

  /* ════════════════════════════════════════════════════════
     Stage 3: 全句發音大魔王 — Full Sentence Boss
     ════════════════════════════════════════════════════════ */
  function renderSentenceBoss(container, ctx, onComplete) {
    const { bab, lessonKey, gs, updateHud } = ctx;
    const targets = buildBossTargets(bab);
    if (!targets.length) { onComplete({ stars: 1, xp: gs.xp }); return; }

    const BOSS_EMOJIS = {
      'sd1-bab1':'🦁','sd1-bab2':'🎪','sd1-bab3':'🦠','sd1-bab4':'🕷️',
      'sd1-bab5':'🌟','sd1-bab6':'🐘','sd1-bab7':'💰','sd1-bab8':'🗺️',
      'sd2-bab1':'😤','sd2-bab2':'👓','sd2-bab3':'🚦','sd2-bab4':'👨‍👩‍👦',
      'sd2-bab5':'🦆','sd2-bab6':'💎','sd2-bab7':'🌿','sd2-bab8':'🎨',
      'sd3-bab1':'🤝','sd3-bab2':'💬','sd3-bab3':'🏆','sd3-bab4':'🌊',
    };
    const bossEmoji = BOSS_EMOJIS[bab.id] || '👾';

    let ti = 0;
    let hitsOk = 0;
    let useFallback = !SibiSpeech.hasRecognition();
    let isRecording = false;

    const wrap = el('div', 'sentence-boss-screen');

    // HP bar
    const info = el('div', 'boss-info');
    const hpLabel = el('div', 'boss-hp-label');
    hpLabel.textContent = tr('bossHp');
    const hpBar = el('div', 'boss-hp-bar');
    const hpFill = el('div', 'boss-hp-fill');
    hpFill.style.width = '100%';
    hpBar.appendChild(hpFill);
    info.appendChild(hpLabel); info.appendChild(hpBar);
    wrap.appendChild(info);

    // Boss character
    const bossEl = el('div', 'boss-character'); bossEl.textContent = bossEmoji;
    wrap.appendChild(bossEl);

    // Target card (shows full sentence)
    const targetCard = el('div', 'boss-target-card');
    const targetSentEl = el('div', 'boss-target-sentence');
    const targetZhEl = el('div', 'boss-target-zh');
    const audioRow = el('div', 'boss-audio-row');
    targetCard.appendChild(targetSentEl); targetCard.appendChild(targetZhEl); targetCard.appendChild(audioRow);
    wrap.appendChild(targetCard);

    // Record area
    const recArea = el('div', 'boss-record-area');

    const meterWrap = el('div', 'level-meter-wrap');
    const meterLabel = el('div', 'level-meter-label'); meterLabel.textContent = tr('liveMicLevel');
    const meter = el('div', 'level-meter');
    const meterFill = el('div', 'level-meter-fill'); meterFill.style.width = '0%';
    meter.appendChild(meterFill);
    meterWrap.appendChild(meterLabel); meterWrap.appendChild(meter);
    recArea.appendChild(meterWrap);

    // Playback area (persistent element, iOS Safari needs same <audio> element)
    const playbackArea = el('div', 'boss-playback-area');
    const audioEl = SibiSpeech.makeAudioEl(null);
    playbackArea.appendChild(audioEl);

    const playMyVoiceBtn = btn('▶️ ' + tr('playMyVoice'), 'btn-secondary', () => {
      const url = SibiSpeech.getLastUrl();
      if (url) SibiSpeech.playUrl(url, audioEl);
      else toast(tr('noRecording'));
    });
    playMyVoiceBtn.disabled = true;
    playbackArea.appendChild(playMyVoiceBtn);

    // Self-rating (always visible)
    const selfRate = el('div', 'boss-self-rate');
    const rateGoodBtn = btn(tr('rateExcellent'), 'btn-primary', () => onRate(true));
    const rateRetryBtn = btn(tr('rateRetry'), 'btn-ghost', () => onRate(false));
    selfRate.appendChild(rateGoodBtn); selfRate.appendChild(rateRetryBtn);
    rateGoodBtn.style.display = 'none';
    rateRetryBtn.style.display = 'none';
    playbackArea.appendChild(selfRate);
    recArea.appendChild(playbackArea);

    // SR feedback
    const srFbEl = el('div', 'boss-target-zh');
    recArea.appendChild(srFbEl);

    // Record button
    const recBtn = btn(tr('record'), 'btn-amber', async () => {
      if (isRecording) {
        isRecording = false;
        recBtn.textContent = '⏳ 處理中…'; recBtn.disabled = true;
        const url = await SibiSpeech.stopRecording();
        recBtn.textContent = tr('record'); recBtn.disabled = false;
        if (url) {
          audioEl.src = url; audioEl.load();
          playMyVoiceBtn.disabled = false;
          rateGoodBtn.style.display = '';
          rateRetryBtn.style.display = '';
        }
        meterFill.style.width = '0%';
        return;
      }
      try {
        isRecording = true;
        recBtn.textContent = '⏹️ 停止錄音';
        rateGoodBtn.style.display = 'none';
        rateRetryBtn.style.display = 'none';
        playMyVoiceBtn.disabled = true;
        audioEl.src = '';
        await SibiSpeech.startRecording((level) => { meterFill.style.width = Math.min(100, level * 100) + '%'; });
      } catch (e) {
        isRecording = false;
        recBtn.textContent = tr('record');
        toast(tr('micDenied') + ': ' + e.message);
      }
    });

    // Auto SR button (non-iOS)
    const srBtn = btn('🎤 ' + tr('startSpeak'), 'btn-amber');
    srBtn.addEventListener('click', async () => {
      srBtn.disabled = true;
      srBtn.textContent = '👂 聆聽中…';
      const target = targets[ti];
      const res = await SibiSpeech.listenOnce(target.id, 9000);
      srBtn.disabled = false;
      srBtn.textContent = '🎤 ' + tr('startSpeak');
      if (res.reason === 'unavailable' || res.reason === 'not-allowed' || res.reason === 'start-failed') {
        useFallback = true; showTarget(); return;
      }
      srFbEl.textContent = res.text ? `${tr('recognized')}: ${res.text}` : '';
      onRate(res.ok);
    });

    const progressEl = el('div', 'boss-progress');
    wrap.appendChild(recArea);
    wrap.appendChild(progressEl);

    const bottom = el('div', 'boss-bottom');
    wrap.appendChild(bottom);
    container.appendChild(wrap);

    function onRate(passed) {
      if (passed) {
        hitsOk++;
        gs.combo++;
        gs.xp += 5;
        SibiAudio.sfx.whoosh();
        bossEl.classList.remove('hit'); void bossEl.offsetWidth; bossEl.classList.add('hit');
        setTimeout(() => bossEl.classList.remove('hit'), 450);
        const hp = Math.max(0, 100 - (hitsOk / targets.length) * 100);
        hpFill.style.width = hp + '%';
        const rect = bossEl.getBoundingClientRect();
        burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, 10);
        if (gs.combo >= 2) showCombo(gs.combo);
      } else {
        SibiAudio.sfx.miss();
        gs.combo = 0;
      }
      if (updateHud) updateHud();

      ti++;
      if (ti >= targets.length) {
        setTimeout(finish, 600);
      } else {
        rateGoodBtn.style.display = 'none';
        rateRetryBtn.style.display = 'none';
        playMyVoiceBtn.disabled = true;
        audioEl.src = '';
        srFbEl.textContent = '';
        setTimeout(showTarget, 400);
      }
    }

    function finish() {
      bossEl.classList.add('ko');
      SibiAudio.sfx.victory();
      const stars = hitsOk >= targets.length ? 3 : hitsOk >= Math.ceil(targets.length * 0.6) ? 2 : hitsOk > 0 ? 1 : 0;
      setTimeout(() => onComplete({ stars: Math.max(1, stars), xp: gs.xp }), 900);
    }

    function showTarget() {
      const t = targets[ti];
      targetSentEl.textContent = t.id;
      targetZhEl.textContent = t.zh;
      progressEl.textContent = `${ti + 1} / ${targets.length}`;
      audioRow.innerHTML = '';
      audioRow.appendChild(btn('🔊 ' + tr('normalAudio'), 'btn-secondary', () => SibiSpeech.speak(t.id, 1.0)));
      audioRow.appendChild(btn('🐢 ' + tr('slowAudio'), 'btn-ghost', () => SibiSpeech.speak(t.id, 0.7)));

      rateGoodBtn.style.display = 'none';
      rateRetryBtn.style.display = 'none';
      playMyVoiceBtn.disabled = true;
      audioEl.src = '';
      srFbEl.textContent = '';

      // Rebuild record controls (keep recBtn reusable)
      recArea.querySelector('button.btn-amber')?.remove();
      if (useFallback) {
        recArea.appendChild(recBtn);
      } else {
        recArea.appendChild(srBtn);
        recArea.appendChild(recBtn);
      }

      // Auto-play TTS hint
      setTimeout(() => SibiSpeech.speak(t.id, 0.85), 500);
    }

    showTarget();
  }

  /* ════════════════════════════════════════════════════════
     Exports (also used by validate script)
     ════════════════════════════════════════════════════════ */
  global.SibiStages = {
    renderAssembly,
    renderDialogue,
    renderSentenceBoss,
    // Exposed for validate script (Node.js replicates these)
    _buildAssemblyPuzzles: buildAssemblyPuzzles,
    _buildDialogueRound: buildDialogueRound,
    _buildBossTargets: buildBossTargets,
    _tokenize: tokenize,
  };
})(window);