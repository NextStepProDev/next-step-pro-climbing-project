// Sets the theme before the first paint. The key and the rule match src/context/ThemeContext.tsx.
(function () {
  var t = localStorage.getItem('nsp-theme')
  if (t === 'system' || !t) t = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  document.documentElement.dataset.theme = t
})()
