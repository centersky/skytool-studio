# Spec Kit v tomto projekte

Používame oficiálny [GitHub Spec Kit](https://github.com/github/spec-kit), pripnutý na
[v1.2.3](https://github.com/github/spec-kit/releases/tag/v1.2.3), s integráciou **Codex**
a PowerShell skriptmi. Je to vývojový workflow; nie je závislosťou aplikácie ani súčasťou
importu alebo exportu vozidiel. Oficiálne generované skilly sú v `.agents/skills/speckit-*`.
Základná integrácia má desať skillov a oficiálne rozšírenie `bug` pridáva ďalšie tri.

## Ako budeme pracovať

Stačí ďalej napísať zadanie bežnou slovenčinou. Agent má používanie nastavené v `AGENTS.md`.
Pri väčšej funkcii najprv spíše výsledné správanie a hranice, potom technický plán, úlohy,
implementáciu a overenie. Nejasnosti sa riešia iba tam, kde podstatne menia výsledok.
Pri oprave chyby zaznamená príznak, overenú príčinu, konkrétnu opravu a výsledok kontroly.
Krátka údržba má primerane stručný záznam; otázka nepotrebuje nové zadanie funkcie.

Ak chceš vyvolať konkrétny krok ručne, tieto názvy patria do **chatu Codexu**, nie terminálu:

```text
$speckit-specify <čo má nová funkcia robiť a prečo>
$speckit-clarify
$speckit-plan <technické obmedzenia existujúceho projektu>
$speckit-tasks
$speckit-analyze
$speckit-implement
$speckit-converge
```

`clarify` je podľa potreby; po `converge` sa prípadné zostávajúce úlohy skutočne dokončia.
Na opravy sa používa samostatný kratší postup s jedným názvom chyby:

```text
$speckit-bug-assess "<popis chyby>" slug=nazov-chyby
$speckit-bug-fix slug=nazov-chyby
$speckit-bug-test slug=nazov-chyby
```

Pravidlá v `.specify/memory/constitution.md` v1.0.0 vychádzajú z existujúceho projektu:
pôvodné YFT/YTD a UV, zachovanie textúr, žiadny falošný natívny export, pôvodný štýl UI
a merateľné overenie. Nezapínajú režim B ani nemenia jeho aktuálne obmedzenia.
Konštitúciu upravuje `$speckit-constitution`. Hotové feature adresáre ostávajú históriou;
nová funkcia dostane nový `specs/NNN-name/`. Záznamy chýb sú v `.specify/bugs/<slug>/`.

## Nastavenie a prenos na Windows

V tomto PC je Specify CLI nainštalované izolovane cez uv z oficiálneho zdroja v1.2.3.
Zdrojový ZIP a záloha projektu pred adopciou sú v ignorovanom `.local/spec-kit/`.
Spec Kit môže fungovať bez Gitu; git/GitHub rozšírenia sa tu neinštalovali.
Z existujúceho zdrojového kódu sa negenerovala fiktívna úplná špecifikácia.

Na inom PC rozbaľ celý projektový ZIP. Pre samotnú aplikáciu zostáva `START-WINDOWS.cmd`.
Pre vývoj so Spec Kitom potrebuješ Python 3.11+ s pip a Codex; potom v projekte spusti:

```sh
npm run spec:setup
npm run spec:check
npm run spec -- version
```

Setup nainštaluje uv a oficiálny balík `specify-cli==1.2.3` do izolovaného prostredia.
Zachová už priloženú konštitúciu, skilly a šablóny. Nevykonáva nový `init` nad projektom.
`spec:check` kontroluje integráciu aj hashe generovaných súborov. Pre bežný CLI príkaz použi
`npm run spec -- <argumenty>`. Po zmene PATH môže terminál potrebovať nové otvorenie.
Nové skilly sa v Codexe sprístupnia od ďalšieho ťahu; ak ich otvorená relácia nezobrazuje,
otvor novú reláciu nad týmto priečinkom.

Ak Windows blokuje priame `.ps1`, spúšťaj skript v samostatnom procese:
`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .specify/scripts/powershell/<skript>.ps1 ...`.
Pre resolver skripty musí byť adresár Specify CLI na PATH; zvyčajne je to
`$env:USERPROFILE\.local\bin`. Globálna execution policy sa nemení.

Generované skilly ani šablóny neupravuj ručne. Projektové pravidlá sú v konštitúcii a
`AGENTS.md`; špecifické šablóny majú podporované projektové overrides. Verzia sa neaktualizuje
potichu: pred jej zvýšením skontroluj oficiálne zmeny a generované súbory.
Automatické lifecycle hooky sú vypnuté; workflow sa vykonáva v aktuálnom chate. Samostatné
spúšťanie ďalšieho Codex procesu, publikovanie a vytváranie issues nie sú zapnuté týmto setupom.

`npm run package:project` prenáša skilly, `.specify/` infraštruktúru aj budúce `specs/`.
Neprenáša lokálne výbery feature, adaptéry, credentials, workflow run state ani závislosti.

Oficiálne návody: [Codex integrácia](https://github.github.io/spec-kit/integrations/codex.html),
[existujúci projekt](https://github.github.io/spec-kit/guides/existing-projects.html),
[inštalácia](https://github.github.io/spec-kit/installation.html).

## Overenie adopcie 24. 10. 2026

- `npm run spec:setup` úspešne obnovil pripnutý CLI; `spec:check` vrátil `ok`, bez
  chýbajúcich alebo zmenených generovaných súborov. Prítomných je všetkých 13 skillov.
- PowerShell vytvorenie plánu a kontrola prerequisites fungovali na izolovanom testovacom
  zadaní bez Gitu; aktívne zadanie skutočného projektu sa pritom nemenilo.
- Rozbalená kópia projektového ZIP-u tiež vrátila stav integrácie `ok`. Opätovné zabalenie
  overilo prenos všetkých skillov a vynechanie skúšobných lokálnych credentials, feature
  pointera, adaptérov, lokálnej konfigurácie a workflow run state.
- Porovnanie so zálohou potvrdilo nezmenených 57 súborov aplikácie, servera, testov a assetov.
  `lint`, 87 regresných testov a zostavenie s 10 API testami prešli. Známe upozornenie Vite
  na veľkosť bundle ostáva.

Lokálny report je `.local/spec-kit/verification-report.json`. Toto je kontrola vývojového
workflow a balenia; nový test vozidiel v OpenIV ani FiveM sa pri nej nevykonával.
Licencia prevzatých Spec Kit súborov je v [MIT license](licenses/spec-kit-LICENSE.txt).
