# Skytool – otvorenie na druhom počítači

1. Rozbaľ celý ZIP do vlastného priečinka, napríklad `Dokumenty\livefivemstudio`.
2. V Codexe vyber **Open folder / Otvoriť priečinok** a otvor priečinok, v ktorom sú
   `AGENTS.md`, `package.json` a `src`. Nepracuj priamo vo vnútri ZIP-u.
3. Na spustenie potrebuješ Node.js 22.12+ alebo 24 LTS s npm a internet pri prvom nastavení.
   Spusti `START-WINDOWS.cmd`. Obnoví závislosti a pripraví natívny exportný nástroj.
4. Otvor `http://localhost:3000` (úvodná stránka) alebo `http://localhost:3000/app` (editor).

Codex môže nadviazať týmto zadaním:

> Pokračuj v existujúcom projekte Skytool. Najprv prečítaj AGENTS.md a docs/PROJECT.md.
> Projekt nainštaluj a spusti podľa OTVORIT-V-CODEXE.md. Zachovaj existujúce funkcie
> vrátane pracovného priestoru Livery Studio V1.

Balík obsahuje aktuálnu aplikáciu, screenshoty, backend, projektové pravidlá pre Codex,
Spec Kit skilly, špecifikácie, testy a setup skripty. Aktuálne má profilové menu,
úložisko projektov účtu a landing page s aktualizovanými fotografiami RAV4.

Vlastné vozidlá YFT/YTD si prenes samostatne. Tajné `.env.local` nastavenia, databáza,
uložené projekty v databáze, lokálne renderovacie binárky a `node_modules` nie sú v ZIP-e.
Účty a kredity vyžadujú vlastné OIDC/PostgreSQL/Stripe nastavenie; podrobnosti sú v
`docs/ACCOUNT-PROJECTS.md` a `docs/STUDIO-CREDITS.md`. Editor možno používať aj s vypnutými účtami.
Offline Cycles render nastavíš cez `SETUP-PHOTO-RENDER.cmd`.

Na obnovenie vývojového Spec Kitu (Python 3.11+ s pip) spusti v priečinku projektu:

```powershell
npm.cmd run spec:setup
npm.cmd run spec:check
```

`PROJECT-ARCHIVE.json` obsahuje zoznam súborov a ich SHA-256. Balenie overuje obsah ZIP-u
spätným otvorením a porovnaním všetkých súborov.
