// Chargé avant l'application : évite un éclair blanc au chargement en thème sombre.
// Même règle que src/lib/theme.ts (clé « kboard:theme » : clair, sombre ou systeme).
try {
  var choix = localStorage.getItem('kboard:theme')
  if (choix === 'sombre' || (choix === 'systeme' && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.dataset.theme = 'sombre'
  }
} catch (e) {
  /* stockage indisponible : thème clair */
}
