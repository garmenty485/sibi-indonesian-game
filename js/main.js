document.addEventListener('DOMContentLoaded', () => {
  SibiEngine.init().catch((err) => {
    console.error(err);
    document.getElementById('app').innerHTML =
      '<div class="error-screen">無法載入課程資料，請透過本機伺服器開啟。<br><small>' + err.message + '</small></div>';
  });
});