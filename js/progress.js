(function (global) {
  const KEY = 'sibi-game-progress-v1';
  const def = () => ({ xp: 0, stars: {}, completedLessons: [], masteredWords: [], settings: { unlockAll: false }, version: 1 });

  function load() {
    try { const r = localStorage.getItem(KEY); return r ? { ...def(), ...JSON.parse(r) } : def(); }
    catch { return def(); }
  }
  function save(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
  function lessonStars(s, k) { return s.stars[k] || 0; }
  function setLessonStars(s, k, n) {
    const prev = s.stars[k] || 0;
    s.stars[k] = Math.max(prev, Math.min(3, n));
    if (!s.completedLessons.includes(k)) s.completedLessons.push(k);
    s.xp += (s.stars[k] - prev) * 20 + 10;
    save(s); return s;
  }
  function addMasteredWord(s, id) {
    if (!s.masteredWords.includes(id)) { s.masteredWords.push(id); s.xp += 2; save(s); }
    return s;
  }
  function isLessonUnlocked(s, k, ordered) {
    if (s.settings.unlockAll) return true;
    const idx = ordered.indexOf(k);
    if (idx <= 0) return true;
    return s.completedLessons.includes(ordered[idx - 1]) || (s.stars[ordered[idx - 1]] || 0) > 0;
  }
  function resetAll() { const s = def(); save(s); return s; }

  global.SibiProgress = { load, save, lessonStars, setLessonStars, addMasteredWord, isLessonUnlocked, resetAll };
})(window);