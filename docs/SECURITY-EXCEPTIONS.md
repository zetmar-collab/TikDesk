# Kontrola zależności w wersji 2.0

Brak aktywnych wyjątków. Wyjątek dla picomatch wygasł 17 grudnia 2026 r. Skrypt wymaga poprawnego raportu npm audit bez alertów, także w narzędziach deweloperskich. Raport trafia do artifacts/npm-audit.json.

Przy aktualizacjach sprawdź wymuszone wersje cross-spawn, minimatch, semver i tar w package.json. Po zmianie zależności powtórz instalację z lockfile, pełny audyt, testy i budowanie NSIS.
