// Runs before the page is painted, so a chosen theme never flashes the default one first.
// The app (src/settings/settings.ts) checks the saved values properly and takes over from here.
(function () {
  var saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('party:settings')) || {};
  } catch (e) {
    // No localStorage, or not JSON: the defaults.
  }
  var dark = saved.scheme === 'dark' || (saved.scheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = saved.theme || 'violet';
  document.documentElement.dataset.scheme = dark ? 'dark' : 'light';
})();
