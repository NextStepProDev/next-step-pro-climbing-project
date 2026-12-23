// Sets the theme before the first paint, by the same rule as src/context/ThemeContext.tsx: the
// stored choice, the system's only when 'system' was chosen, dark otherwise.
(function () {
  var t = localStorage.getItem('nsp-theme')
  if (t === 'system') t = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark'
})()
