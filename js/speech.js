(function (global) {
  const SR = global.SpeechRecognition || global.webkitSpeechRecognition;

  /* ── TTS ─────────────────────────────────────────────── */
  let idVoice = null;
  let _unlocked = false;
  let _sylHighlightCb = null;

  function pickVoice() {
    const vs = speechSynthesis.getVoices();
    idVoice = vs.find((v) => v.lang === 'id-ID') || vs.find((v) => v.lang && v.lang.startsWith('id')) || null;
  }

  function ensureVoices() {
    if (!('speechSynthesis' in global)) return;
    pickVoice();
    if (!idVoice) speechSynthesis.onvoiceschanged = pickVoice;
  }

  function unlockAudio() {
    if (_unlocked) return;
    _unlocked = true;
    SibiAudio._unlock();
    if ('speechSynthesis' in global) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0.001;
      speechSynthesis.speak(u);
      speechSynthesis.cancel();
    }
  }

  function cancelSpeak() {
    if ('speechSynthesis' in global) speechSynthesis.cancel();
  }

  function speak(text, rate, syllablesStr) {
    if (!('speechSynthesis' in global)) return Promise.resolve(false);
    cancelSpeak();
    const parts = syllablesStr ? syllablesStr.split(/-|\s+/).filter(Boolean) : [];
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'id-ID';
      u.rate = rate || 1.0;
      if (idVoice) u.voice = idVoice;
      let si = 0;
      let iv;
      u.onstart = () => {
        if (parts.length && _sylHighlightCb) {
          iv = setInterval(() => {
            _sylHighlightCb(si % parts.length);
            si++;
          }, Math.max(140, (450 / (rate || 1.0)) / parts.length));
        }
      };
      u.onend = () => {
        if (iv) clearInterval(iv);
        if (_sylHighlightCb) _sylHighlightCb(-1);
        resolve(true);
      };
      u.onerror = () => {
        if (iv) clearInterval(iv);
        resolve(false);
      };
      speechSynthesis.speak(u);
    });
  }

  function onSyllableHighlight(cb) { _sylHighlightCb = cb; }

  /* ── Speech Recognition ──────────────────────────────── */
  function normalize(s) {
    return (s || '').toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
  }

  function similarity(a, b) {
    const x = normalize(a), y = normalize(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    const wx = x.split(' '), wy = new Set(y.split(' '));
    let m = 0;
    wx.forEach((w) => { if (wy.has(w)) m++; });
    return m / Math.max(wx.length, wy.size);
  }

  function listenOnce(target, ms) {
    return new Promise((resolve) => {
      if (!SR) { resolve({ ok: false, reason: 'unavailable', text: '' }); return; }
      const rec = new SR();
      rec.lang = 'id-ID';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      let done = false;
      const finish = (p) => {
        if (done) return;
        done = true;
        try { rec.stop(); } catch (_) {}
        resolve(p);
      };
      const t = setTimeout(() => finish({ ok: false, reason: 'timeout', text: '' }), ms || 8000);
      rec.onresult = (e) => {
        clearTimeout(t);
        const text = e.results[0][0].transcript;
        const sc = similarity(text, target);
        finish({ ok: sc >= 0.65, score: sc, text, reason: sc >= 0.85 ? 'excellent' : sc >= 0.65 ? 'close' : 'retry' });
      };
      rec.onerror = (e) => { clearTimeout(t); finish({ ok: false, reason: e.error || 'error', text: '' }); };
      rec.onnomatch = () => { clearTimeout(t); finish({ ok: false, reason: 'nomatch', text: '' }); };
      try { rec.start(); } catch (e) { clearTimeout(t); finish({ ok: false, reason: 'start-failed', text: '' }); }
    });
  }

  /* ── MediaRecorder (iOS Safari fix) ─────────────────── */
  let _recorder = null;
  let _stream = null;
  let _analyser = null;
  let _analyserAC = null;
  let _levelRaf = null;
  let _lastUrl = null;
  let _levelCb = null;

  function getBestMime() {
    const types = ['audio/mp4', 'audio/mp4;codecs=mp4a.40.2', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm'];
    for (const t of types) {
      try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (_) {}
    }
    return '';
  }

  async function startRecording(onLevel) {
    if (global.speechSynthesis) global.speechSynthesis.cancel();
    _levelCb = onLevel || null;
    _stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    // Live level meter via AnalyserNode
    try {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (AC) {
        _analyserAC = new AC();
        const src = _analyserAC.createMediaStreamSource(_stream);
        _analyser = _analyserAC.createAnalyser();
        _analyser.fftSize = 256;
        src.connect(_analyser);
        const buf = new Uint8Array(_analyser.frequencyBinCount);
        const tick = () => {
          _analyser.getByteFrequencyData(buf);
          const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
          if (_levelCb) _levelCb(avg / 128);
          _levelRaf = requestAnimationFrame(tick);
        };
        _levelRaf = requestAnimationFrame(tick);
      }
    } catch (_) {}

    const mime = getBestMime();
    const opts = mime ? { mimeType: mime } : {};
    const chunks = [];
    _recorder = new MediaRecorder(_stream, opts);
    _recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

    return new Promise((resolve) => {
      _recorder.onstop = () => {
        // CRITICAL: stop all tracks to release mic + switch audio back to speaker on iOS
        if (_stream) _stream.getTracks().forEach((t) => t.stop());
        if (_levelRaf) cancelAnimationFrame(_levelRaf);
        if (_analyserAC) _analyserAC.close().catch(() => {});
        if (_levelCb) _levelCb(0);

        const type = (_recorder && _recorder.mimeType) || (chunks[0] && chunks[0].type) || 'audio/mp4';
        const blob = new Blob(chunks, { type });
        if (_lastUrl) URL.revokeObjectURL(_lastUrl);
        _lastUrl = URL.createObjectURL(blob);
        resolve(_lastUrl);
      };
      _recorder.start();
    });
  }

  function stopRecording() {
    return new Promise((resolve) => {
      if (!_recorder || _recorder.state === 'inactive') { resolve(_lastUrl); return; }
      _recorder.addEventListener('stop', () => resolve(_lastUrl), { once: true });
      _recorder.stop();
    });
  }

  /** Create a fully iOS-Safari-compatible playback element */
  function makeAudioEl(url) {
    const a = document.createElement('audio');
    a.setAttribute('controls', '');
    a.setAttribute('playsinline', '');
    a.setAttribute('controlslist', 'nodownload noplaybackrate');
    a.style.cssText = 'width:100%;border-radius:12px;margin-top:4px;';
    if (url) { a.src = url; a.load(); }
    return a;
  }

  function playUrl(url, audioEl) {
    if (global.speechSynthesis) global.speechSynthesis.cancel();
    if (audioEl) {
      if (audioEl.src !== url) { audioEl.src = url; audioEl.load(); }
      try { audioEl.currentTime = 0; } catch (_) {}
      return audioEl.play().catch((e) => { console.warn('play:', e); });
    }
    const a = new Audio(url);
    a.setAttribute('playsinline', '');
    return a.play().catch((e) => { console.warn('play:', e); });
  }

  function getLastUrl() { return _lastUrl; }

  global.SibiSpeech = {
    unlockAudio, ensureVoices, cancelSpeak, speak, onSyllableHighlight,
    listenOnce, similarity,
    hasRecognition: () => !!SR,
    hasTts: () => 'speechSynthesis' in global,
    startRecording, stopRecording, makeAudioEl, playUrl, getLastUrl,
  };
})(window);