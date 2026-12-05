function showError(msg) {
  console.error('[AETHER_DRIFT_ERROR]', msg);
  const toast = document.getElementById('errorToast');
  if (toast) {
    toast.textContent = 'Error: ' + String(msg || 'Unexpected error');
    toast.style.display = 'block';
  }
  const splash = document.getElementById('splashScreen');
  if (splash) {
    splash.classList.add('hidden');
  }
}

window.addEventListener('error', (e) => {
  showError(e.error?.message || e.message || String(e));
});

window.addEventListener('unhandledrejection', (e) => {
  showError(e.reason?.message || String(e.reason));
});
