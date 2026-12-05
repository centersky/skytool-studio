# Skytool — FiveM Vehicle & Livery Studio

**Photoshooting** v hornom paneli otvorí osvetlenú garáž alebo tmavé štúdio.
Auto aj vybraný diel môžeš odfotiť s aktuálnymi textúrami a zapnutými majákmi do HD/4K PNG.
Po zavretí sa vrátiš k pôvodnému editoru aj neuloženým UV úpravám. [Postup](docs/PHOTOSHOOTING.md).

React + TypeScript + Three.js editor vozidiel, UV máp a polepov s rozhraním v štýle Blenderu. Lokálne Express API poskytuje knižnicu návrhov, generovanie variantov a voliteľné Gemini rozšírenie.

## Lokálne spustenie

Potrebný je **Node.js 22.12+ alebo 24 LTS** a npm. Príkazy fungujú aj na Windows.

Na inom Windows PC rozbaľ celý projektový ZIP a spusti **START-WINDOWS.cmd**. Prvé spustenie nainštaluje npm závislosti a lokálny nástroj pre natívny YTD export; potrebuje internet. Potom otvor http://localhost:3000 a nechaj okno servera otvorené. Modely importuj vlastné — projektový balík neobsahuje vozidlá ani súkromné API kľúče.

```sh
npm ci
npm run dev
```

Otvor **http://localhost:3000**. Server predvolene počúva na `127.0.0.1:3000`. Port a adresu nastavíš cez `PORT` a `HOST`. Pri hostovaní v kontajneri môže byť potrebné `HOST=0.0.0.0`.

API kľúč nie je potrebný na lokálny editor ani generátor návrhov. Pre Gemini skopíruj `.env.example` na `.env.local` a vyplň `GEMINI_API_KEY`. `.env.local` sa načíta pred `.env`; systémové premenné majú prednosť. Kľúč zostáva na serveri. Pri chýbajúcom kľúči alebo zlyhaní cloudového volania sa použije lokálny generátor.

Importuj vlastný model a otvor **UV Template**: vyber existujúcu livery textúru, rozmer, pozadie a exportuj PNG šablónu z pôvodných UV. Tvorba návrhov a vrstiev je v samostatnom **AI Livery Studio**.

Veľkosť pravého panela, UV/AI editora a pomer Outliner/Properties nastavíš potiahnutím deliacich čiar. Samostatne sa dá meniť výška zoznamu textúr, materiálov a náhľadu textúry; nasledujúce ovládanie sa posunie. Rozmery sa ukladajú v prehliadači. Dvojklik na deliacu čiaru obnoví daný rozmer, **View → Reset Panel Layout** celé rozloženie. [Ovládanie a overenie panelov](docs/PANEL-LAYOUT.md).

V **Surface detail & material color** môžeš zväčšiť skutočné UV zadných dverí alebo iného dielu bez zmeny exportu. Ak nárazník používa samostatnú spoločnú diffuse textúru, panel ponúkne jej nepriehľadnú jednotnú farbu a vypíše všetky zdieľané diely. Takéto zmeny možno zahrnúť do pôvodného YTD cez **Export Ready-to-Paint**. Nepridávajú sa tým nové UV ani nezávislý polep na zdieľaný plast.

**Edit Template** ponúka vizuálnu úpravu: klikni na diel v 3D, vyber jeho zvýraznený UV ostrov
a myšou ho presuň, otoč alebo zmeň mierku. Zmeny vidíš ihneď na skutočnom meshi.
**Save UV changes** zapíše a nezávisle overí natívne UV; **Cancel changes** vráti návrh.
Voliteľne možno pridať existujúcu podporovanú plochu do voľného miesta livery mapy.
Template aj 3D sa po uložení obnovia z nezávisle otvoreného modelu. Export potom obsahuje
modifikované dodané YFT súbory, plný YTD a validačné správy; originály možno obnoviť.
Nová 3D geometria, chýbajúce vertex atribúty a shader cloning ostávajú nepodporované.
[Presný podporovaný rozsah a postup](docs/ADVANCED-UV.md).

**Export Ready-to-Paint** vytvorí ZIP s dodaným YFT/hi párom, skutočným YTD, polepom, šablónou a offline validačnou správou. Pred prvým použitím spusti `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup-asset-export.ps1`. Režim A zachováva pôvodné modely; Advanced UV exportuje overené natívne zmeny existujúcich UV/priradení. Všeobecná prestavba topológie zostáva vypnutá. [Postup, požiadavky a hranice overenia](docs/READY-TO-PAINT.md).

Pri výmene vonkajšieho polepu importuj **celý pôvodný YTD** a v exporte vyber iba príslušnú livery textúru. Ostatné textúry vrátane mipov a metadát zostanú zachované; report uvádza úplný inventár a porovnanie hashov. Bez originálneho YTD je export štandardne vypnutý. Nový slovník sa vytvorí iba pri explicitnej voľbe **Create a new YTD**. Po aktualizácii projektu cez `START-WINDOWS.cmd` sa starý natívny adaptér automaticky prestaví.

Import, náhľad, šablóny a export sú spoločné pre vozidlá: používajú ich skutočné meshe, materiálové samplery, UV kanály, názvy a rozmery textúr. Nie sú viazané na konkrétnu značku ani názov súboru. Pri nepodporovanom formáte alebo chýbajúcich dátach aplikácia oznámi konkrétny dôvod; nejde o garanciu podpory každého GTA exportéra alebo šifrovaného modelu.

Aktuálny ZIP celého zdrojového projektu vytvoríš cez `npm run package:project`. Výsledok je `.local/github-upload/livefivemstudio-latest.zip`; balenie znovu otvorí ZIP a overí SHA-256 každého súboru. Obsahuje aplikáciu, assety rozhrania, server, natívny adaptér, setup, testy a dokumentáciu; generované závislosti, lokálne SDK, dočasné výstupy a tajné nastavenia sa neprenášajú.

## Kontroly

Vývoj používa **GitHub Spec Kit** pre zadanie → plán → úlohy → realizáciu → overenie a
samostatný postup na opravy chýb. Pravidlá projektu sú v `.specify/memory/constitution.md`;
skilly sú v `.agents/skills/`. Stačí poslať ďalšie zadanie v chate. Na inom PC sa vývojové
nástroje obnovia cez `npm run spec:setup`, kontrola je `npm run spec:check`.
[Ovládanie a nastavenie Spec Kitu](docs/SPEC-KIT.md).

```sh
npm run lint
npm test
npm run test:api
```

`lint` kontroluje TypeScript. `test` spustí unit a regresné testy. `test:api` zostaví aplikáciu, spustí dočasný produkčný server na voľnom porte a preverí stránku, bundle aj API bez Gemini kľúča. Testovací server sa po kontrole ukončí.

Celý import vlastného skutočného modelu overíš pri spustenom lokálnom serveri cez `npm run verify:import -- cesta/vozidlo.yft cesta/vozidlo.ytd`. Na Windows používa izolovaný headless Edge. Testuje aj reakciu UI počas načítania, zrušenie importu a export PNG. Výstupy sú pod `.local/browser-verification/`; nastavenia sú v [UV dokumentácii](docs/UV-TEMPLATES.md).

## Produkčný režim

```sh
npm run build
```

Potom nastav `NODE_ENV=production` a spusti `npm start`. V PowerShelli:

```powershell
$env:NODE_ENV = 'production'
npm.cmd start
```

`npm run preview` poskytuje iba Vite náhľad frontendu. Na aplikáciu vrátane API použi `npm start`. `npm run clean` odstráni generované build súbory.

## Dokumentácia

- [AGENTS.md](AGENTS.md) — pravidlá štýlu a ďalších zmien.
- [Mapa projektu](docs/PROJECT.md) — štruktúra, dátový tok, API a známe rozpracované časti.
- [UV šablóny](docs/UV-TEMPLATES.md) — čistý export, výber panelov a overenie na vlastnom YFT/YTD.

OBJ export ukladá `.obj` aj sprievodný `.mtl`; ponechaj ich v rovnakom priečinku. PNG/DDS sú exporty textúry. `.yft.xml` je definícia/metadáta a `.YTD PNG` nie je natívny binárny YTD archív. Hranice RAGE a GLB workflow sú uvedené v mape projektu.
