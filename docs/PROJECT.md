# Mapa projektu

**Profil a projekty účtu (31. 10. 2026):** ikona vpravo hore otvára skutočný účet,
aktuálny režim účtovania, pravidelne obnovovaný zostatok, históriu, nastavenia a odhlásenie.
My Projects ukladá a obnovuje projekty v PostgreSQL vrátane pôvodných súborov, geometrie,
textúr a uložených úprav. Vyžaduje nakonfigurované účty a `npm run credits:migrate`;
pri vypnutých účtoch nie je ukladanie dostupné. Voľný orbit kamery a dočasné nástroje sa
neukladajú, rozpracované UV treba pred uložením potvrdiť alebo zrušiť.
Podrobnosti: [ACCOUNT-PROJECTS.md](ACCOUNT-PROJECTS.md).

**Skytool landing page (30. 10. 2026):** verejný úvod je na `/`, editor na `/app`.
Texty a karty majú postupné nástupy; úvod obsahuje pohyblivý text a jemné svetelné efekty.
Ovládač Pause animations a systémové reduced-motion nastavenie obmedzia pohyb; opakované
animácie sa mimo úvodu pozastavia. Všetkých šesť záberov bolo obnovených presne z
`Desktop/rav4pz.yft` a `Desktop/rav4pz.ytd`, nie zo staršieho podpriečinka `rav4pz/stream`.
Pôvodné súbory zostali nezmenené. Záznam: `.specify/maintenance/landing-motion-assets.md`.
`/pricing` otvorí sekciu Studio Credits a `/login` zobrazuje dostupnosť účtu s odkazom
na existujúce OIDC prihlásenie. Staré návraty `/?studioCheckout=...` stále otvárajú editor
a peňaženku; prihlasovací callback zostáva na `/`. Landing načítava editor až po vstupe.
Používa skutočné screenshoty RAV4 z aplikácie a porovnanie pôvodnej grafiky vypnutej/zapnutej
na lakovaných materiáloch pri rovnakej kamere. Nejde o generovanie nového polepu.
Ceny balíkov sa načítajú z existujúceho
chráneného API po prihlásení; pri vypnutom účtovaní sa nezobrazujú fiktívne ponuky.
Reálne OIDC/Stripe služby stále vyžadujú vlastnú konfiguráciu. Stránka nie je publikovaná
na verejnej doméne. Overenie: `specs/012-skytool-landing/validation.md`, `verify:landing`.


**Livery Studio V1 (11. 12. 2026):** v karte **Livery** importuj vozidlo a vyber jeho
textúru polepu. Identifikácia nasníma predný, bočný a zadný pohľad. S nakonfigurovaným
Gemini 4 Hydrogen server skúsi obrazové rozpoznanie. Bez služby ponúkne odhad podľa názvu súboru.
Značku, model a typ karosérie môžeš vždy upraviť. Generate vytvorí tri návrhy a použije
len dostupné panely z overených UV. Preview zobrazí návrh v 3D, Apply uloží výsledné
pixely do textúry projektu a Cancel zruší náhľad. Dočasný náhľad sa pri zmene scény,
cieľovej textúry alebo odchode z karty zahodí. Starší generátor zostáva vypnutý.

V1 pracuje s pôvodným UV kanálom zvoleného materiálu. Overuje použitie jednotlivých
texelov, aby malé prekrytie nevyradilo celý bok. Pôvodnú farbu ponechá v spoločných
oblastiach, kde si mapovanie panelov odporuje. Text presúva v rámci panelu, kým sa
zmestí celý na súvislú vonkajšiu plochu. Ak ju nenájde, zobrazí dôvod vynechania.
Malé detaily na koncoch karosérie s neúmerne veľkou plochou v atlase chráni vrátane
oboch pôvodných evidenčných tabuliek Riotu. Tento ochranný filter využíva geometriu.
Rozmery textúry majú limit 8 192 px na stranu a 32 Mi pixelov.
[Overenie na Riote](../.specify/bugs/livery-native-flanks/test.md).

V **Design Prompt** možno pridať až šesť referenčných fotiek. **Align & Reconstruct**
z pôvodného YFT vytvorí pohľady s identifikovateľnými bodmi. Gemini nájde ich polohu
vo fotkách a označí grafiku. Skytool vyráta kameru, odmietne slabé zhody a premietne
farby viditeľnej grafiky na pôvodné UV. Sklá s nezávislými natívnymi vrcholmi dokáže
presunúť do voľných oblastí existujúcej sklenej textúry. Pri chýbajúcej externej textúre
skla vytvorí neutrálne tónovaný podklad. Výsledný YFT a YTD nezávisle otvorí CodeWalker.Core.
**Open 3D result** otvorí overený výsledok v editore, **Reload source vehicle** otvorí
pôvodné vstupné súbory a **Download YFT + YTD** uloží výsledok s reportom.

Skytool skúša Gemini 4 Neon (high), Gemini 4 Hydrogen (xhigh) a Gemini 3.5 Flash-Lite (high)
a berie prvý výsledok, ktorý prejde kontrolou zarovnania. Pri rekonštrukcii je potrebný
funkčný serverový kľúč a natívny exportér. Ak chýba použiteľný paint atlas, miesto pre
samostatné UV, alebo je textúra skla vložená v YFT, problematická plocha sa vynechá.
Fotky musia ukázať dostatok pevných bodov rovnakého modelu. Skytool zachytí len viditeľnú
grafiku vo fotkách. V **Photo concept options** vytvorí **Generate Photo Concept** samostatný
návrh s pruhmi a nápismi.
Voliteľný transparentný PNG erbu dodá originálne pixely pre jeho umiestnenie a zostáva
v prehliadači. Model navrhuje rozloženie a Skytool ho premietne na overené UV vybraného
cieľa. Presnosť závisí od fotiek a pokrytia panelov. Samostatné textúry skiel a zložité
vzory mimo súčasných možností projekcie si vyžadujú ďalšie spracovanie. Pri chybe zarovnania
zostanú fotky vybrané. Pri výpadku Gemini možno cez **Photo concept options** vytvoriť
lokálny farebný návrh z fotiek a následne použiť Preview, Apply alebo Cancel. Tento návrh
prenáša vzorkované farby. Text pridá podľa zadania. Textové zadanie naďalej podporuje tri offline návrhy.
Živé overenie s pôvodným nastavením Hydrogen prešlo na `hyundai1.yft` a `hyundai1.ytd` so šiestimi fotkami
Mestskej polície Partizánske, s erbom aj bez neho. Preview a Cancel zachovali textúru
projektu, Apply prevzal presné pixely z Preview. Pôvodné súbory a geometria si zachovali
kontrolné súčty. Išlo o overenie v 3D editore. Pri teste nového nastavenia vrátili Neon
aj Hydrogen chybu kvóty pre používaný kľúč. Výber modelu a úroveň uvažovania v odpovedi
overujú regresné testy.

Na originálnom modeli Kia Sportage `RNR1` so štyrmi fotkami Handlovej vrátil Flash-Lite
natívny archív s dvoma zarovnanými zábermi. V 3D preniesol časť modrého pruhu, pričom
nápisy a erb neboli použiteľné. Registrácia kamery sama nezaručuje úplnosť grafiky.

**Pracovné priestory:** horné karty **Model, Livery, UV Editor, Materials, Lights, Extras, Photoshoot**
prepínajú nástroje existujúceho editora. Scene Outliner a kontextové Properties tvoria jeden
pravý nastaviteľný dok. Lights, Extras a Photoshoot používajú ten istý dok. Import je vo **File**,
Studio Credits v účte vpravo hore a **Export vehicle** s ponukou ďalších formátov vpravo dole.
UV Editor ponúka spoločný 3D/UV pohľad. Rovnaký viewport
a skryté pripojené panely zachovávajú UV návrhy, nastavenia, výber a históriu. Režimy a
Properties sa obnovujú pre každý priestor v rámci relácie. Pôvodné kľúče rozloženia ostávajú
kompatibilné. [Rozloženie](PANEL-LAYOUT.md), [overenie](../specs/011-vehicle-workspaces/validation.md).

**Extras:** karta načíta očíslované diely vozidla podľa kostí `extra_N` vrátane `extra_ten` pre číslo 10.
Prepínač zobrazí alebo skryje všetky siete extra a stav sa synchronizuje so Scene Outlinerom.
GLB a OBJ exportujú viditeľnú geometriu. Natívny export YFT v režime Mode A vyžaduje viditeľnosť
všetkých pôvodných dielov. Extras môžeš zobraziť naraz tlačidlom **Show all**.

**Studio Credits:** voliteľné PostgreSQL peňaženky, OIDC relácie, Stripe Checkout/webhooky,
serverové cenové ponuky a atómové rezervácie. Účtovanie až po úspešnej serverovej operácii;
refundácie vrátane dlhu, história a admin ceny. Predvolene vypnuté; produkcia potrebuje vlastnú
databázu, HTTPS, OIDC a Stripe konfiguráciu. Lokálne browser nástroje/exporty zostávajú bez
poplatku. [Nastavenie a hranice](STUDIO-CREDITS.md), [overenie](../specs/010-studio-credits/validation.md).



**Photoshooting — voľné uhly:** kamera-side rez garážou dočasne odkrýva steny spolu s
vybavením/stropom a používa sa aj v PNG a offline snímke. Predvoľby zahŕňajú obe bočné
strany a všetky štyri ¾ pohľady. Samostatný 32° objektív, zadné plošné dosvetlenie,
zadný LED pás a miernejší kontrast/drsnosť podlahy upravujú iba fotografický režim.
Plná miestnosť zostáva v odrazovej sonde; dáta vozidla a kamera editora sa zachovajú.
Real-time PBR stále nie je fyzikálny Cycles render a nevytvára chýbajúce detaily assetov.
Overenie: `.specify/bugs/photoshooting-camera-visibility/` a `verify:photo-angles`.

**EČV / ŠPZ** osadí prednú a zadnú slovenskú tabuľku na importované PC RSC7 vozidlo. Nástroj nájde držiak, zobrazí 3D náhľad a umožní vybrať povrch alebo doladiť osadenie ručne. **Apply plates to vehicle** načíta výsledný YFT a YTD do editora. Rovnaký postup používajú svetlá, blikanie aj Non-ELS konverzia. Šípka pri **Export vehicle** vracia poslednú aplikovanú zmenu v aktuálnej relácii. [Postup a overenie](../specs/017-apply-vehicle-changes/validation.md)

**Značka SKYTOOL** je súčasťou exportovaných modelov. Pri natívnych YFT je v metadátach hlavného drawable, mimo geometrie a textúr. Po opätovnom importe sa zobrazí v stavovom riadku. [Overenie](../specs/018-skytool-export-mark/validation.md)

**Emergency Lights — Flash controls:** pôvodné sirény a ich `lightGroup` možno vyberať
jednotlivo/v skupinách, zapínať/vypínať, meniť Single/Double/Triple/Steady alebo vlastnú
32-krokovú masku, fázu, intensity a setting-wide BPM. Save/Load configuration je
validovaný JSON viazaný na presné pôvodné súbory. Export dopĺňa ohraničené zmeny
existujúcich atribútov neotáčavého BPM-synchronizovaného META a nezávislé čítanie cez
CodeWalker.Core; nevytvára nové kontroléry ani geometriu. ELS/script systémy, rotátory,
neúplné/nesynchronizované nastavenia a nezávislé podčasti spoločného mesh zostávajú
výslovne obmedzené. Studio preview nie je emulácia GTA/ELS. Pozri
[Emergency Lights](EMERGENCY-LIGHTS.md) a [overenie](../specs/008-emergency-pattern-controls/validation.md).

**Značky a svetlá:** automatické dopĺňanie čísiel bolo na žiadosť používateľa odstránené.
Zostáva pôvodná geometria a grafika značky; generovanie pri spawne v GTA/FiveM sa nemení.
V tooli sa nenahrádza chýbajúci herný font aproximáciou. Oprava svetiel zostáva: natívne
lampové shadery používajú bielu emisiu modulovanú skutočným atlasom, takže predné optiky
nepreberajú červený demo tint a zadné červené/oranžové bunky zostávajú farebné.
Overenie odstránenia: `.specify/bugs/remove-generated-registration/`.

**Offline fotenie:** samostatné **Ultra Realistic 4K Render** odovzdá presné viditeľné
mesh/UV/material/PNG dáta Blenderu 4.5 LTS Cycles. Finálny 3840 × 2160 PNG používa
nepriame svetlo, ray-traced odrazy a mäkké tiene; interaktívny náhľad zostáva zachovaný.
Geometria sa nenahrádza a pôvodné YFT/YTD sa nemenia. Presnosť sa overuje nezávislým
spätným čítaním polí a pixelov; GTA shadery sa prekladajú iba v rozsahu podporovaného
PBR náhľadu, chýbajúce mapy a nepodporované efekty sú výslovné obmedzenia.
Vyžaduje samostatný lokálny Blender setup, nie súčasť projektového ZIP-u.
[Použitie a hranice](PHOTOSHOOTING.md), [aktuálne overenie](../specs/007-offline-photo-render/validation.md).

**Photoshooting:** karta Photoshoot otvorí fotografický režim s lokálnou
osvetlenou garážou/tmavým štúdiom, voľnou kamerou, detailom skutočného dielu, existujúcimi
majákmi a PNG v HD/4K. Editor, rozpracované UV, kamera a pôvodné dáta sa pri návrate zachovajú.
Fotenie je nepriehľadný štúdiový PNG výstup; video, transparentné výrezy ani emulácia GTA/ELS
nie sú podporované. [Použitie, presné rozmery a technické hranice](PHOTOSHOOTING.md),
[overenie na skutočných vozidlách](../specs/004-photoshooting/validation.md).

**Detailing garáž:** aktualizácia podľa troch dodaných fotografií pridáva skutočné LED plásty,
diamanty, roštovú podlahu a dielenské vybavenie. Fotoaparát používa odrazy tejto miestnosti,
dočasný leštený lak/jemné sklo, neutrálne plošné svetlá, 2048px tieň a rozpočtované supersampling
pre presný predvolený 4K PNG. Bežný editor ani natívne dáta sa nemenia. Detail zdrojového
modelu/polepu sa nedá týmto vykresľovaním nahradiť; nové polygóny ani chýbajúce shaderové mapy
sa nevymýšľajú. [Overenie a hranice](../specs/005-detailing-garage/validation.md).

**Luxusná foto referencia:** aktuálna scéna používa presne tri diamanty, orámované stropné
plásty, zaoblené skrinky a podsvietený pult. PBR podlaha vzorkuje skutočný zrkadlený pohľad
na auto/miestnosť; geometrická GTAO oklúzia pridáva kontaktné tienenie bez nepriehľadných
blokov zo skiel/žiar. PMREM má do 1024px, odraz podlahy do 2048px a AO do 1600px.
Efekty sú dočasné, obnovujú render stav a nepočítajú sa v nehybnej scéne. Je to obmedzený
real-time PBR renderer, nie plná simulácia nepriamych lúčov; detail závisí od pôvodných assetov.
[Overenie aktuálnej verzie](../specs/006-luxury-photo-rendering/validation.md).

Skytool je webový editor vozidiel a polepov pre GTA V / FiveM. Rozhranie vychádza z Blenderu: šesť dostupných pracovných priestorov, 3D viewport, kompaktné ľavé nástroje a spoločný pravý Scene Outliner/Properties. Po spustení je v scéne kocka.

Značka, odložené načítanie GLTF nástrojov a odstránenie neimplementovaných volieb
Clouds/Voronoi sú zaznamenané v [SKYTOOL-MAINTENANCE.md](SKYTOOL-MAINTENANCE.md).
Statický GLB/glTF import teraz prejde skutočným parserom pred výmenou scény. Zachová
zdrojové UV a transformácie v pôvodnom normalizovanom paint náhľade; plné glTF materiály,
animácie, skinned/instanced meshe ani natívny GTA export z glTF sa tým nepodporujú.

Dekóder zachováva pôvodnú alfa masku vrátane nulovej alfy BC3/BGRA a transparentnej
palety BC1; iba explicitný XRGB formát nemá alfa kanál. Priehľadnosť vrstiev určuje
skutočný `vehicle_decal` shader, nie názov textúry. Decal plátna a PNG/DDS/Ready-to-Paint
snímky sa nevyplnia podkladovým lakom. Pri spoločnom paint/decal cieli používa 3D
samostatné materiálové varianty; export zachová zdrojovú alfu. Oprava čierneho prekryvu
a selektívneho svietenia majákov je zaznamenaná v
`.specify/bugs/vehicle-preview-visibility/`. Náhľad žiary nie je emulácia FiveM/ELS runtime.

Natívne sklá používajú skutočný diffuse sampler aj pri názve generickej hernej textúry,
jediný alfa priechod a odlesky bez objemovej refrakcie. Predvolený tint .65 a ovládanie
priehľadnosti zostávajú; sklá/polepy nevrhajú binárny nepriehľadný tieň. Nulová alfa
podporovaných emisívnych/interior2/badge shaderov nezapisuje čiernu farbu a hĺbku;
paint dátová alfa sa nepoužíva ako cutout. Úvodné helper-only `renderer.compile` po
uvoľnení PMREM bolo odstránené kvôli chybným GPU programovým odkazom na ANGLE/D3D11.
`verify:orbit-render -- vehicle.yft original.ytd` kontroluje skutočné MSAA aj tiene,
otáčanie nad/pod autom, zapnuté majáky, návrat k identickému obrázku a nezmenené dáta.
Podrobnosti: `.specify/bugs/orbit-render-artifacts/`. Tiene ani antialiasing sa nevypínajú.

Import kolies zachováva samostatné zdrojové meshe, materiály, presné diffuse referencie,
UV kanály, indexy a natívny pôvod aj pri zrkadlení. Chýbajúca externá tire textúra používa
existujúci tmavý gumový materiál; dodané diffuse pixely sa nepremaľujú. **Wheels → Normal /
Hidden** v hornej lište viewportu skryje celé detegované zostavy kolies len v náhľade,
vrátane disku pri nerozdeliteľnom zdrojovom meshi. Nemení natívne YFT/YTD ani per-part
visibility; scéna GLB/OBJ sa naďalej exportuje podľa skutočnej viditeľnosti. Existujúce
umiestňovanie štyroch inštancií z lokálneho kolesa má pôvodné obmedzenia (nepotvrdzuje
správne rozmiestnenie neštandardných viacnápravových vozidiel). `verify:wheels` overuje
materiály a prepínanie na skutočnom modeli; `verify:models` aj UV/indexy každej inštancie.

## Štruktúra

| Súbor / priečinok | Zodpovednosť |
| --- | --- |
| `src/main.tsx` | Vstup React aplikácie. |
| `src/App.tsx` | Stav scény, importy, workspaces, materiály, vrstvy, história a exportné príkazy. |
| `src/index.css`, `index.html` | Globálne štýly, fonty a metadata; väčšina štýlov je v Tailwind triedach komponentov. |
| `components/Viewport3D.tsx` | WebGL, osvetlenie, Orbit/TransformControls, výber meshov, textúry a exporty. |
| `components/BlenderToolPanels.tsx` | Nástroje, navigácia, N-panel, outliner a properties. |
| `components/ResizablePanels.tsx` | Zdieľané deliace čiary, nastavenie veľkostí editorov a sekcií, lokálne uloženie a reset rozloženia. Pozri `PANEL-LAYOUT.md`. |
| `components/UvMapStudio.tsx` | Jednoduchý export šablóny pôvodných UV pre zvolenú livery textúru, náhľad existujúceho polepu a zbalené voliteľné vodidlá. |
| `components/SurfaceMaterialControls.tsx`, `utils/surfaceTextures.ts` | Detail existujúceho dielu a explicitná jednotná farba spoločnej diffuse textúry; všetci používatelia ostávajú viditeľní a natívne väzby nezmenené. |
| `components/VisualUvEditor.tsx`, `utils/visualUv.ts`, `utils/advancedUv*.ts`, `server/nativeUv.ts` | Vizuálny Edit Template: výber 3D/2D, presun/rotácia/mierka skutočných UV, živý GPU náhľad, natívny zápis a nezávislé otvorenie YFT. Pozri `ADVANCED-UV.md`. |
| `components/LiveryStudioV1Panel.tsx`, `utils/liveryStudioV1.ts` | Identifikácia vozidla, tri návrhy a projekcia na pôvodné UV. |
| `components/MaterialShaderEditor.tsx` | Samostatný editor RAGE materiálov. |
| `components/PartsAndRigPanel.tsx` | Samostatný panel dielov a rig animácií. |
| `components/ImportExportPanel.tsx` | Samostatný import/export panel. Hlavný layout používa prevažne `BlenderToolPanels`. |
| `three/vehicleBuilder.ts` | Three.js objekty, materiály, UV projekcia, overlaye a rig kinematika. |
| `three/proceduralTextures.ts` | Canvas vykresľovanie polepu, vrstiev, vzorov, dezénu a karbónu. |
| `three/sceneExport.ts` | OBJ/MTL export viditeľných meshov, transformácií, indexov a UV. |
| `components/ReadyToPaintExportDialog.tsx`, `utils/readyToPaintClient.ts` | Exportný dialóg režimu A, snímka aktuálnych polepov a stiahnutie ZIP-u. |
| `utils/readyToPaint.ts` | Fingerprint pôvodnej geometrie a kontrola zmien vyžadujúcich natívny zapisovač YFT. |
| `server/readyToPaintExport.ts`, `tools/AssetExportCli/` | Natívny export YTD cez oddelený proces CodeWalker.Core, nezávislé UV overenie, značka SKYTOOL v metadátach YFT a validačný report. |
| `utils/rageFormats.ts` | Typy scény, metadata YFT/YTD, UV projekcie a serializácia XML/OBJ/MTL. |
| `utils/rsc7BinaryParser.ts` | RSC7 dekompresia, meshe, shadery, kosti, textúry a DXT dekódovanie. |
| `utils/yftMeshParser.ts` | Import OBJ/CodeWalker/RSC7, normalizácia a procedurálne ukážkové vozidlá. |
| `utils/liveryUvMapper.ts` | Panely, chirality, prekryvy, UV ostrovy a šablóny. |
| `utils/rsc7Geometry.ts` | Overené natívne LOD zoznamy, identita geometry bufferov a typy importného auditu. |
| `utils/uvGeometryAudit.ts` | Nezávislé účtovanie zdrojových trojuholníkov, dôvody vyradenia, UV švy, otvorené hrany a orezanie. |
| `utils/uvTopology.ts` | Presné spojenie trojuholníkov cez mesh/UV hrany, obrysy ostrovov a testy skutočného prekrytia. |
| `utils/uvTemplateRenderer.ts` | Spoločný renderer troch režimov, PNG export, filtrovanie textúrových cieľov a pôvodné rozmery. |
| `scripts/verify-uv-model.ts` | Overenie importovaného skutočného YFT/YTD a export PNG pod `.local/uv-verification/`. |
| `utils/vehicleImportClient.ts`, `workers/vehicleImport.worker.ts` | Import geometrie, UV analýza a dekódovanie textúr mimo hlavného vlákna; priebeh a zrušenie importu. |
| `utils/pngEncoding.ts` | Bezstratové PNG textúr vo workerovi bez čakania na GPU canvas encoder. |
| `hooks/useLiveryTexture.ts`, `utils/textureBinding.ts` | Presné textúrové väzby a načítanie obrázkov s ochranou pred oneskorenou odpoveďou po zmene výberu alebo scény. |
| `three/textureMaterials.ts` | Lokálne materiály importovaných meshov a spoločné farebné nastavenie náhľadu. |
| `scripts/verify-browser-import.ts` | Import skutočného YFT/YTD v izolovanom prehliadači, reakcia UI, zrušenie a PNG download. |
| `scripts/verify-vehicle-models.ts` | Overenie viacerých skutočných modelov priamo proti zdrojovým indexovým/vertexovým bufferom a materiálom. |
| `utils/liveryKnowledgeLibrary.ts` | Knižnica, vyhľadávanie, návrhy, referenčné rekonštrukcie, textové úpravy a DDS encoder; používa ho aj server. |
| `utils/blenderMeshOps.ts` | Primitíva a operácie nad mesh geometriou. |
| `utils/vehiclePresets.ts` | Východiskové materiály, rig, kocka, predvoľby a typy vrstiev. |
| `server.ts` | Express API, voliteľné Gemini volania, Vite middleware a produkčné súbory. |
| `src/**/*.test.ts` | Testy formátov, UV, textúr, návrhov a exportu. |
| `tests/server.test.ts` | HTTP testy skutočne spusteného produkčného servera. |
| `public/assets/aistudio/` | Obrázkové podklady aplikácie. |
| `.aistudio/`, koreňové PNG | Pôvodné referenčné artefakty a screenshoty. |
| `.agents/skills/`, `.specify/`, `specs/` | Spec Kit 1.2.3: Codex skilly, konštitúcia, PowerShell šablóny a workflow; nové feature zadania a samostatné záznamy opráv. Pozri `SPEC-KIT.md`. |

Relatívne cesty `components/`, `three/` a `utils/` sú v `src/`.

## Dátový tok

Emergency Lights exportuje iba zmenené súbory ako aktualizáciu pôvodného kompletného
resource. Nezmenený slovník, handling, manifest a závislosti sa nevyhadzujú ani
nenahrádzajú minimálnym novým resource. Samotná zhoda pixelových hashov nedokazuje,
že hra načítala správny slovník; biele povrchy vyžadujú aj pôvodné nastavenie resource.
Pozri `.specify/bugs/emergency-resource-texture-loss/`.

Emergency Lights rieši embedded textúry cez skutočný ShaderGroup/TextureDictionary
pred rovnomenným externým YTD. Ohraničený RGB export upraví aj pôvodné pixelové
buffery base/hi YFT, bez serializácie fragmentu a so zachovaním všetkých ostatných
resource bajtov. Náhľad používa tie isté vložené pixely; META nemôže prekryť ich
farbu. Duplicity/aliasy a nepodporované mapy zostávajú blokované, malé zmiešané
kompresné okraje sa reportujú. Ready-to-Paint Mode A sa nemení. Skutočná AMG kontrola
je v `.specify/bugs/emergency-embedded-textures/`; FiveM overenie opravy zostáva samostatné.

Emergency Lights má pod farbami zapínateľný **Live 3D preview** (Flashing / Steady inspection).
`three/emergencyPlayback.ts` ovláda iba overené emisívne meshe, obnoví ich materiály a z exportu
vynechá dočasnú žiaru/svetlá. META masky majú označené štúdiové časovanie; bez nich je
alternujúci fallback. Nejde o emuláciu ELS ani o runtime overenie. Pozri `EMERGENCY-LIGHTS.md`.

Emergency Lights má od opravy `emergency-shade-match` predvolené zjednotenie odtieňa
a jasu s overenou pôvodnou cieľovou farbou. Zahŕňa aj existujúce chromatické cieľové
oblasti v tej istej textúre; farebné tieňovanie sa normalizuje, alpha a striedavé
sekvencie zostávajú zachované. Neisté referencie sa nepoužijú a report uvedie fallback.
Staré zachovanie tieňovania zostáva voliteľné. Podrobnosti sú v `EMERGENCY-LIGHTS.md`.

Oprava `emergency-visible-colors` rozlišuje Corona/META od viditeľného Appearance/YTD.
Selektívne mení pôvodnú farebnú rodinu aj na overených lokálnych spoločných krytoch
pri siren emitteroch. Iné RGB koncové farby, alpha/indexy a materiálové vlastnosti
zostávajú zachované. Komprimované zmiešané okraje a legacy mip chvosty môžu zostať
pôvodné; report uvádza zvyšné pixely. META náhľad nepremaľuje povrchy. RAV4 round-trip
a UI regresia sú v `.specify/bugs/emergency-visible-colors/test.md`; opravený FiveM
runtime vyžaduje hernú kontrolu.

1. `App` spracuje import a vytvorí diely, materiály a mapu `ParsedYftPartGeometry`.
2. `Viewport3D` cez `vehicleBuilder` vytvorí skupiny a meshe; `geometryRevision` vyvoláva rebuild.
3. `proceduralTextures` vykreslí vrstvy podľa UV analýzy. Canvas slúži ako živá textúra v 3D.
4. Viewport vracia zvolenú geometriu do `App`; jednoduchý UV panel číta pôvodné ostrovy priamo z analýzy importu.
5. Livery Studio V1 vytvára štruktúrované návrhy a rasterizuje ich do vybratej textúry. Pri nedostupnej službe Gemini funguje lokálny generátor.
6. OBJ číta skutočné meshe viewportu. PNG/DDS vykreslia čistý polep s rovnakou UV analýzou bez diagnostických mriežok.

## API

| Metóda / cesta | Výsledok |
| --- | --- |
| `GET /api/health` | Stav servera a nakonfigurovaný režim `gemini` / `uv_knowledge_engine`; neoveruje platnosť kľúča. |
| `POST /api/livery-studio/identify` | Identifikácia z troch pohľadov alebo odhad podľa názvu súboru. |
| `POST /api/livery-studio/concepts` | Tri návrhy s prvkami ohraničenými na overené panely. |
| `POST /api/ai/library-search` | Záznamy podľa `query` a voliteľnej `category`. |
| `POST /api/ai/livery` | Tri návrhy, prvý `spec`, referencie a údaj `source`. |
| `POST /api/ai/reference-analyze` | Faithful/creative návrhy z indícií a voliteľne obrázkov. |
| `POST /api/ai/edit-command` | Upravený stav a popis operácie; vyžaduje `currentState.layers`. |

Postup spustenia a kontrol je v koreňovom `README.md`. API testy vynútia lokálny generátor, použijú voľný port a ukončia testovací server. Dev server na porte 3000 je samostatný.

## Opravy pri úvodnej údržbe

Konflikt esbuild/Vite, Windows príkazy, `.env.local`, testovacie skripty, OBJ/MTL export, UV konzistencia PNG/DDS, čistenie scény a histórie, história cez Ctrl+Z/Redo, načítanie geometrie pri výbere predvoľby, lokálny fallback UV generátora a validácia bez UV analýzy. Vyhľadávanie zohľadňuje explicitné trojmiestne číslo pred všeobecnými synonymami.

## Známe hranice a nadväzujúca práca

- **Emergency Lights:** samostatný nastaviteľný panel automaticky skenuje dodané YFT/YTD/META, umožňuje výber v 3D/zozname, hromadnú farbu, reset a skutočný validovaný export. Ohraničené zápisy zahŕňajú existujúce natívne RGB polia, presne prepojené siren META farby a bezpečné YTD/embedded YFT RGB bloky pri zachovaní alfa/indexov a ostatných resource bajtov. Shaderové/vertex light farby, ELS/script controllery a nové svetlá ostávajú nepodporované; panel uvádza dôvody/chýbajúce súbory. Legacy neúplné mip bloky ostávajú pôvodné. AMG overenie pokrýva obe vložené modelové textúry aj pôvodné META, nie skutočný YFT LightAttributes zápis. Pozri [Emergency Lights](EMERGENCY-LIGHTS.md) a `.specify/bugs/emergency-embedded-textures/`.

- **Natívny RAGE export:** Ready-to-Paint režim A uchováva pôvodný YFT/hi pár byte po byte a vytvára skutočné YTD, PNG a report. Voliteľné Advanced UV Editing zapisuje existujúce Half2/Float2 UV a kompatibilné ShaderMapping priradenia priamo do pôvodného RSC7, so zhodou všetkých ostatných bajtov a nezávislým overením. Nová topológia, chýbajúce UV atribúty a klonovanie shaderov sú naďalej nepodporované. Samostatný `.yft.xml` zostáva definíciou/metadátami a `.YTD PNG` iba PNG obrázkom. [Postup natívneho exportu](READY-TO-PAINT.md), [podporované pokročilé úpravy](ADVANCED-UV.md).
- **Prenos a rôzne vozidlá:** `npm run package:project` pripraví overený zdrojový ZIP a `START-WINDOWS.cmd` vykoná prvé nastavenie na inom Windows PC. Natívna pipeline nemá zoznam povolených áut; smerovanie polepu sleduje skutočného vlastníka textúry aj pri rozdielnom názve YFT/YTD. Chýbajúcu požadovanú textúru možno pridať do jediného dodaného slovníka; nejednoznačné viaceré slovníky sa nehádajú. Skutočné QA pokrýva Crafter, RAV4 a Pajero; nepodporované vstupy sa naďalej odmietajú.
- **Zachovanie veľkých YTD:** AMG `testamg` používa 212 MiB resource so 196 textúrami. Import YTD číta deklarovaný pointer list bez pôvodného 96-položkového cutoffu a má samostatný limit 512 MiB; limit modelov zostáva 128 MiB. Neúspešný import sa nevydáva za slovník s náhradnými slotmi. Natívny export vyžaduje pôvodný YTD alebo explicitnú voľbu vytvoriť nový. Menia sa iba zvolené livery záznamy; report obsahuje úplný inventár a pôvodné/výstupné hashe. Rozmery nemusia byť mocninami dvojky: 1892 × 1420 sa zachováva s jedným kompatibilným mipom; mipy ostatných textúr zostávajú pôvodné. Adaptér protokolu 2 sa po aktualizácii cez `START-WINDOWS.cmd` automaticky zostaví znova.
- **Detail a farby povrchov:** zväčšenie dielu je iba náhľad; celý PNG sa nemení. Explicitná nepriehľadná jednotná farba bežnej diffuse textúry sa aplikuje na všetky jej pôvodné materiálové väzby. Poškodený hlavný atlas sa tým neprebalí a nárazník sa nepridá do iného texture targetu. Chránené shadery sú vylúčené; pridanie nezávislého polepu na spoločný plast stále vyžaduje režim B. AMG front bumper test (`verify:surfaces`) overuje živý náhľad, pôvodný YFT a 195 zachovaných textúr pri výmene iba 4px spoločnej textúry; hlavný polep ostáva pôvodný.
- **Autorský shader:** `authoredShader` zachováva skutočný názov z YFT popri zjednodušenej preview hodnote `shader` a patrí do natívneho fingerprintu. Kontrola spoločných farieb používa túto pôvodnú identitu a CodeWalker preverí všetky texture sampler referencie vrátane iných fragmentových modelov/LOD. Základný `vehicle_interior` sa môže v zdrojovom aute používať na vonkajšom plaste (AMG); názov preview shadera sa preto nepovažuje za dôkaz typu povrchu. Zápis sa odmietne, ak je tá istá textúra naviazaná aj na chránený shader alebo nefarebný sampler.
- **Rekonštrukcia modelu:** procedurálna náhrada je povolená iba pre výslovne označené interné ukážky `LSC_STUDIO_DEMO`. Bežný upload s nečitateľnou, nepodporovanou alebo šifrovanou geometriou vráti chybu a ponechá predchádzajúcu scénu. Čiastočne dekódovaný vozidlový mesh sa nevydáva za úplný import.
- **GLB/GLTF:** import vymieňa geometriu osobitne vo viewporte. Treba ho zjednotiť s mapou editovateľných dielov v `App`, zachovať transformácie vnorenej hierarchie a overiť rebuild po editácii. Externé `.gltf` zdroje nie sú komplexne spracované.
- **História:** zachytáva vrstvy a vybrané materiálové parametre; nepokrýva všetky mesh operácie, importy ani štetcové ťahy.
- **Import RSC7:** decoder odmieta neúplný výstup a kontroluje súčet veľkostí system/graphics segmentov. Natívny `DecompressionStream` v prehliadači vracal pri `rav4pz` iba prefix dát; následná nesprávna analýza vytvorila vyše 156-tisíc UV ostrovov a zablokovala stránku. Spoločný fflate decoder a worker odstraňujú túto cestu.
- **Rôzne vozidlové exportéry:** `crafteraf1` má v deskriptoroch nulové pomocné počty trojuholníkov/vertexov. Používajú sa overené počty priamo z priradených bufferov. Pôvodné odmietnutie všetkých deskriptorov spustilo párovanie nesúvisiacich bufferov podľa poradia, ktoré vytvorilo rozpadnuté auto; táto náhradná cesta bola odstránená. Vertex deklarácia musí zodpovedať stride a podporovanému PC Float3 formátu pozícií; neznáme rozloženie sa neháda. Nefinitné pozície sa nenahrádzajú nulami.
- **Farby a materiály:** náhľad používa biele svetlá, sRGB vstup/výstup a [Khronos PBR Neutral](https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral). Zdrojové PNG sa farebne neupravujú. Presná obrazová zhoda s Blenderom vyžaduje rovnaký display transform, svetlá a materiály; ich nastavenia zo screenshotu nemožno vyčítať. Obe vetvy náhľadu vrátane automatických kontrol používajú rovnaké prostredie a farebnú transformáciu.
- **Väzby textúr:** výber textúry výbavy v properties slúži na jej kontrolu a nemení polep karosérie. Obrázkový override obsahuje vlastný textúrový cieľ; oneskorený starší load sa neaplikuje. Import YTD vyberie iba cieľ skutočne požadovaný aktuálnym modelom. Chýbajúca textúra importovaného meshu nepoužije polep iného materiálu a zmenený obsah cache sa zahodí. Import iného vozidla odstráni textúry predchádzajúceho vozidla; spoločné slovníky treba podľa potreby načítať znovu.
- **UV sampler materiálu:** predvolený náhľad aj šablóna vyberajú kanál podľa skutočnej väzby textúry. Crafterov `vehicle_paint3` / `DiffuseSampler2` používa UV1; RAV4 `vehicle_paint1` / `DiffuseSampler` používa UV0. Globálne UV0 spôsobovalo premietanie grafiky kapoty na iné panely. Polia oboch kanálov zostávajú pôvodné; chýbajúci požadovaný UV1 sa nedopĺňa UV0 ani automatickým unwrapom. Nepodporovaný UV2 (`vehicle_paint9` / `DiffuseSampler`) sa odmieta s vysvetlením. Náhľad stále nenahrádza kompletnú implementáciu všetkých RAGE shaderov a ich viacvrstvového miešania. Podrobnosti a pôvod šikmých hrán v zdrojovom UV Craftera sú v `docs/UV-TEMPLATES.md`.
- **UV a prekresľovanie:** nový import začína s pôvodnými UV bez predchádzajúceho otočenia, posunu alebo mierky. Statická scéna neposiela ďalšie rovnaké snímky na GPU. Rig hlási pohyb až do ustálenia; otáčanie, presun kamery, damping ovládania a transformácie naďalej prekresľujú scénu.
- **Voľná kamera:** OrbitControls umožňuje celý rozsah pohľadov nad aj pod vozidlom a neobmedzené vodorovné otáčanie. Plynulosť, zoom, pan a existujúce preset pohľady zostávajú zachované; ide o pôvodné orbit ovládanie so stabilnou osou nahor. `npm run verify:camera` pri bežiacom dev serveri preverí skutočné gestá, pohľad na podvozok, plný vodorovný obeh, damping, zoom, pan, póly a preset návraty. Voliteľný argument je cesta k skutočnému YFT. Test pozoruje kameru iba v upravenej odpovedi dev modulu pre izolovaný prehliadač; produkčná aplikácia nemá test API. Výstupy sú v `.local/camera-orbit/`.
- **Vizuálny Edit Template:** myš mení reálne náhľadové UV, Save ich zapisuje do pôvodných natívnych bufferov podľa presných source face IDs. Cancel obnoví UV; neuložený návrh blokuje export. Samostatný ostrov so spoločnými natívnymi vrcholmi potrebuje nepodporované rozdelenie švu. Rotácia pri normálovej mape potrebuje regeneráciu tangentov a odmietne sa. `verify:visual-uv` overuje AMG a RAV4 bez zmeny ostatných UV/geometrie; skutočný hi partner pre tieto lokálne vzorky nebol dodaný. Zmeny iného súboru páru sa neprenášajú odhadom.
- **Modifikátory/režimy:** niektoré ovládacie prvky používajú zjednodušené zdieľané operácie; nejde o úplný Blender/Sollumz toolset.
- **Referencie a AI:** lokálny analyzátor používa knižnicu a indície. Texty o confidence nie sú meraním presnosti na reálnych fotografiách. Cloudový režim potrebuje samostatné overenie s kľúčom a dostupným Gemini modelom.
- **Výkon:** JavaScript prekračuje odporúčaný Vite limit. GLTF nástroje sa už načítavajú na požiadanie; ďalšia možná práca sú samostatné chunky voliteľných AI/UV panelov. Idle GPU scény a uvoľňovanie zdrojov musia zostať zachované.
- **Vizuálna QA:** `verify:import` používa izolovaný headless Edge na Windows (softvérový WebGL). Overuje samostatný YFT, následný YTD, spoločné nahratie, zrušenie, reakciu UI a PNG export. Screenshoty sú pod `.local/browser-verification/`. Bežný profil Opery a výkon na GPU používateľa sa týmto testom nemenia ani nepotvrdzujú.

- **Úplnosť UV šablón:** rozhoduje materiálová väzba aj na kosti `chassis`. Podobné bounds ani spoločný vertex buffer nevyradia iný submesh. `verify:uv` vytvára podrobný audit zdrojových trojuholníkov. Neznáme LOD členstvo zostáva zachované; úplný fragmentový graf zatiaľ nie je implementovaný. Otvorené zdrojové plochy a zrútené UV sa neopravujú vymyslenou geometriou. Podrobnosti a počty skutočného modelu sú v `docs/UV-TEMPLATES.md`.
- **UV šablóny civilných vozidiel:** UV Editor vie zobraziť a exportovať pôvodné UV obrysy karosérie aj bez textúry polepu. Pri zrútenom mapovaní **Generate Body Template** vytvorí projekciu pre samostatný OBJ a PNG. V rámci jednej projekcie sa môžu prekrývať plochy. Pôvodný YFT bez materiálu polepu vyžaduje samostatný modelársky krok. Pri referencii bez slovníka YTD sa pre PNG predvolí 2048 × 2048.
