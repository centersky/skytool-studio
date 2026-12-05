# Photoshooting

Fotografický režim otvorí horná karta **Photoshoot**. Jeho nástroje sú v spoločnom
pravom doku pod **Scene Outliner**, vedľa hlavného 3D pohľadu. Ostatné karty zostávajú
dostupné; prepnutie zachová fotografické nastavenia, UV návrh aj projekt. Rozbehnutý
offline render pokračuje aj pri skrytom paneli. Počas krátkeho Capture PNG sa prepnutie
dočasne zablokuje. Na úzkom okne sa karty posúvajú vodorovne a panely sa ukladajú pod seba.

Garáž teraz vychádza z dodaných detailingových fotografií: čierne štruktúrované murivo,
sivá roštová dlažba, stropné LED plásty, diamanty na stenách, skrine a pracovný stôl.
Svetlá garáže sa odrážajú na podporovanom laku a skle; nejde iba o výmenu pozadia.
Nové fotenie predvolene používa **4K**. **Lighting** upravuje aj jas LED a ich odrazy.

Kamera používa samostatný 32° fotografický objektív s menším perspektívnym naťahovaním.
Pred kamerou sa automaticky odkryje príslušná stena spolu so skrinkami, LED, lištami či
stropom. Funguje to pri zadných/bočných záberoch, voľnom obiehaní aj užšom ráme; auto sa
nikdy neschováva ani neupravuje. Rovnaké odkrytie používa náhľad, PNG aj snímka pre Cycles.
Po každom vykreslení sa viditeľnosť miestnosti obnoví; odrazová environment sonda naďalej
obsahuje kompletnú garáž. Výsledok je vedomý štúdiový rez miestnosťou, nie pohľad cez pevnú stenu.
Zadná plošná výplň a skutočný zadný LED pás dopĺňajú osvetlenie auta zozadu. Podlaha má
jemnejší kontrast, lineárnu mapu drsnosti a striedmejší Fresnel odraz, aby neprebíjala polep.

Luxusná referencia má samostatnú trojicu spojených diamantov, orámovaný stropný panel,
zaoblené hrany skriniek a teplé podsvietenie pracovnej dosky. Leštená vzorovaná podlaha
teraz odráža skutočné auto aj svetlá podľa polohy kamery. Pri pohľade pod podlahou sa jej
odraz vypne. Nižší predný šikmý záber približuje kompozíciu dodanej referencii.

## Použitie

### Značky a svetlá

Automatické generovanie čísiel bolo odstránené. Fotenie používa pôvodnú grafiku a geometriu
značky bez náhradného písma, prekresľovania pozadia alebo registračných shaderových masiek.
Tool nemení YFT/YTD ani generovanie čísiel pri spawne v GTA/FiveM. Ak model potrebuje herný
font alebo shader, náhľad ho už nenahrádza približným riešením. Staré renderovacie snímky
obsahujúce vygenerované čísla sa odmietnu s požiadavkou znovu načítať vozidlo.

Bežné importované svetlá už nepoužívajú červenú farbu demo emisívneho materiálu na celý
atlas. Farba emisie pochádza z pôvodnej optiky: biele predné, červené zadné a oranžové
bunky zostávajú podľa originálneho obrázka. Súbory ani farby majákov sa touto opravou nemenia.

### Offline Ultra Realistic 4K Render

**Ultra Realistic 4K Render** je samostatná lokálna vetva Blender **Cycles 4.5 LTS**.
Nemení interaktívny renderer ani pôvodné **Capture PNG**. Používa path tracing,
nepriame osvetlenie, skutočné lesklé odrazy, plošné mäkké tiene, denoising a AgX.
Stropné plásty, presne tri diamanty, skrinky, steny a vzorovaná podlaha sú reálne
geometrické objekty; pôvodné emisívne diely auta osvetľujú okolie bez pomocných kruhov.

Na Windows jednorazovo dvakrát klikni na **SETUP-PHOTO-RENDER.cmd**, prípadne použi príkaz:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup-photo-render.ps1
```

Setup overí oficiálny SHA256 a rozbalí prenosný Blender do ignorovaného `.local/blender`.
Alternatíva je serverová premenná `BLENDER_PATH` s cestou k Blenderu 4.5 LTS. Na inom
PC sa renderer inštaluje osobitne; projektový ZIP neobsahuje jeho binárky ani vozidlá.

V Photoshooting nastav **Landscape 16:9**, kameru a majáky, potom spusti tlačidlo.
Finálny PNG má vždy **3840 × 2160**. Počas výpočtu môžeš ďalej prezerať scénu;
render používa nemennú kópiu stavu pri spustení. **Cancel render** alebo zavretie
foto panela render ukončí. Hotový výsledok má odkazy **4K PNG** a **Validation report**.
Čas závisí od modelu, textúr a GPU; prvé jadro Cycles sa môže kompilovať dlhšie.
Preferuje OptiX/CUDA/HIP, inak CPU; chyba zariadenia sa ukáže bez náhradného WebGL obrázka.

Bridge prenáša skutočné aktuálne viditeľné meshe raz, pôvodné indexy, lokálne pozície,
normály, svetové transformácie, samostatné UV kanály, materiálové skupiny a bezstratové
dekódované pixely aktuálnych textúr. Shaderový UV transform a flipY sa preložia do uzlov,
zdrojové UV sa neprepisujú. Blender nezávisle porovná spätne načítané vertex/index/UV
a materiálové polia aj hashe dekódovaných PNG pred povolením výsledku. RGBA snímky sa
kódujú priamo zo skopírovaných bajtov bez opätovného canvas PNG zaokrúhľovania;
RGBA8 DataTexture zachová aj RGB pod nulovou alfou. Nezávislý audit sa neobchádza.
Majáky zachytia
jeden okamih; diagnostické sprites a bodové výplňové svetlá auta sa nekopírujú.
Iba materiály výslovne naviazané živým emergency controllerom dostanú prepočet preview
gainu na radianciu Cycles (50×); zdrojová emisívna intenzita a tento koeficient sú v reporte.
Farby, pixely, alpha maska a geometria svietidiel zostávajú zachované, bez odhadu podľa mena.
Ak sú naviazané svietiace meshe v pôvodnej póze mikroskopické, report to výslovne uvedie.
Nezväčšujú sa: GTA shaderové žiary/animácie sa neemulujú a takéto svetlá môžu byť sotva viditeľné.
Normály majú aj presný Float32 atribút používaný shaderom, pretože Blender interne
komprimuje vlastné split normály; tým sa nestratí pôvodný smer pri prenose.
Pôvodné YFT/YTD archívy sa vôbec neposielajú do Blenderu a zostávajú nezmenené.

**Hranice presnosti:** ide o preklad podporovaných aktuálnych PBR väzieb náhľadu,
nie úplnú implementáciu GTA/RAGE shaderov, fragmentového grafu ani všetkých pôvodných máp.
Chýbajúce originálne diffuse textúry zostávajú uvedené v reporte spolu s ponechaným
existujúcim materiálom; nové náhradné textúry ani diely sa nevyrábajú. Hardvérový polygon
offset sa v Cycles nereprodukuje. Nepodporované morph/skinned/vehicle instances,
vlastné shadery, chýbajúce sampler UV, neúplné buffery alebo fyzikálne rozšírenia sa
odmietnu konkrétnou chybou. Report overuje presnosť prenosu aktuálne importovanej
scény; nepotvrdzuje úplnosť zdrojového YFT importu ani OpenIV/FiveM runtime zhodu.
Detail auta a log stále závisí od zdrojových assetov, bez remeshingu alebo AI náhrad.

Server povoľuje jeden render, 256 MiB ZIP / 512 MiB rozbalených dát a časový limit
90 minút. Izolované úlohy a logy sú v `.local/photo-renders`; ďalšie spustenia čistia
staré výsledky a ponechajú najviac dva predchádzajúce. Upload obsahuje iba overené
buffery/PNG/manifest, nikdy spustiteľný Python alebo `.blend`. Lokálny `scene.blend`
vzniká iba z dôveryhodného bridge skriptu pre nezávislú kontrolu.

### Interaktívne fotenie

1. Importuj vlastné YFT/YTD a priprav polep, polohu dielov a zobrazenie kolies v editore.
2. Otvor **Photoshooting**. Vyber **Detail garage** alebo **Dark studio** a nastav **Lighting**.
3. Použi Front/Rear, Right side/Left side alebo pravé i ľavé ¾ zábery. Myšou môžeš ďalej voľne otáčať kameru a približovať.
4. Klikni na skutočný diel v 3D a stlač **Detail** pre jeho záber. Pôvodný výber editora sa nemení.
5. **Beacons** zapne existujúce rozpoznané emisívne svetlá. Vo fotorežime svietia súvislo, s aktuálnymi farbami a nastaviteľnou silou.
6. Vyber rám, rozlíšenie a **Capture PNG**. Náhľad zachováva rovnaký pomer strán ako výsledná fotka.
7. Krížik, horné tlačidlo alebo **Escape** obnoví editor, kameru a rozpracované UV úpravy.

| Rám | HD | 4K |
| --- | --- | --- |
| Landscape 16:9 | 1920 × 1080 | 3840 × 2160 |
| Square 1:1 | 1920 × 1920 | 3840 × 3840 |
| Portrait 3:4 | 1440 × 1920 | 2880 × 3840 |

PNG obsahuje skutočne zobrazené auto, textúry, svetlá a prostredie. Výberové obrysy,
osi, kostra, kolízie, UV pomôcky, transform gizmo a HTML rozhranie sa nefotia.
Panel používa spoločné nastaviteľné rozdeľovače; na úzkej obrazovke sa poskladá nad viewport.

## Zachovanie dát a hranice

Fotenie nemení geometriu, UV, textúrové pixely, natívne súbory, uložené farby ani časovanie majákov.
Existujúci UV editor zostáva pripojený aj pri skrytí, aby sa nestratil jeho neuložený návrh.
Turntable sa počas fotenia pozastaví; pôvodné nastavenie zostáva zachované. Pózy a skryté kolesá sa rešpektujú.
Garáž je lokálna 3D scéna mimo koreňa vozidla; nepridáva sa do exportovaného vozidla.

Výstup je nepriehľadný PNG. Video, transparentné výrezy ani fyzikálny ray tracing nie sú súčasťou tejto funkcie.
Majáky potrebujú skutočné rozpoznané emitery; chýbajúce dáta sa nenahrádzajú umelými svetlami.
Ide o štúdiový náhľad, nie o emuláciu osvetlenia GTA/ELS alebo overenie FiveM runtime.
Výsledný detail stále závisí od dodaného modelu a textúr. Fotenie nevytvára nové polygóny,
nenahrádza chýbajúce normal/spec mapy a nevymýšľa detail polepu, ktorý v zdrojovom YTD nie je.
Veľkosť fotky kontroluje limit textúr/renderbufferov GPU a rozpočet 16 miliónov pixelov;
prekročenie sa oznámi bez tichého zmenšenia. Pri nedostatku grafickej pamäte zvoľ HD.

## Implementácia a overenie

`src/three/photoStage.ts` vlastní architektúru, textúry, inštancované LED a samostatné svetlá/tiene.
`src/three/photoLook.ts` vytvára do 1024px PMREM odrazy výhradne zo skutočného prostredia bez auta
(512px pri menšom GPU limite).
Počas kreslenia dočasne používa leštený lak, jemnejšie sklo a svetlá garáže; všetky pôvodné
materiály, mapy, alfa, osvetlenie a environment sa obnovia v `finally`. Guma, vybavenie a
emisívne materiály sa nepremaľujú na lesklý lak. Zdrojové pixely, UV a natívne súbory sú nedotknuté.

`photoFloorReflection.ts` vykreslí miestnosť a vozidlo z orezanej zrkadlenej kamery, pričom
podlaha je počas snímania skrytá. Lineárny HDR odraz vstupuje do PBR materiálu podlahy
so závislosťou od uhla a drsnosti; nepoužíva sa fotografia ani odraz podlahy do seba.
Odraz má najviac 2048px na dlhšej strane. `photoOcclusion.ts` počíta GTAO zo skutočných
hĺbok a normál pri najviac 1600px. Pôsobí na nepriame osvetlenie a mierne na difúznu
zložku ako aproximácia zástinu plošných svetiel. Sklo, alfa výrezy, svietiace plochy a žiary
nevytvárajú nepriehľadné AO prekážky. Nejde o plošné stmavenie hotovej fotografie.
Jemná optická žiara je vyhradená pre skutočné LED a aktívne emitery. Pomocný radiálny
tieň editora sa vo fotke nepoužije; kontakty vychádzajú z geometrie a tieňovej mapy.
Všetky rozpoznané plochy a žiary majákov ostávajú viditeľné. Na sekundárne dosvetlenie
vo fotorežime sa vyberajú najviac dve najvýraznejšie pomocné bodové lampy; pôvodné
lampy a ich stav sa po kreslení obnovia. Prvý prepočet nového osvetlenia môže podľa
GPU/ovládača chvíľu trvať. Statická scéna potom nevykresľuje opakovane rovnaké snímky.

`src/three/photoStudio.ts` spravuje hranice skutočných mesh častí, kameru a snímku.
`photoStageVisibility.ts` spravuje dočasné odkrytie výslovne zoskupených častí miestnosti
podľa svetovej polohy kamery a skutočného cieľa. Tieto časti sa obnovia aj po chybe a
výpočet nevyžaduje ďalšie identické GPU snímky. Offline snímka skopíruje rovnaké odkryté
stage meshe synchronizovane pred prvým await; zdrojové vozidlo zostáva úplné a nemenné.
Zachytenie prebehne v tej istej scéne a kamere pri pixel ratio 1. HD používa do 2× lineárnych
vzoriek a 4K do 1,25×, ak to dovolí GPU a 16M pixelov. Následne kvalitne zmenší snímku na
presne zvolený rozmer PNG; pôvodné textúry sa nezväčšujú. Pri menšom GPU limite sa obmedzí
iba extra vzorkovanie, nikdy deklarovaný rozmer PNG. V `finally` sa obnoví renderer/kamera.
Až potom prebehne asynchrónne PNG kódovanie. Bloom používa fyzické rozmery, aby pri návrate
na HiDPI nevznikla dočasná 4K × pixel ratio alokácia.

Pri testovaní sa opravil aj únik starších výberových, kolíznych a kostrových pomôcok:
ich odstránenie teraz uvoľní výhradne vlastné geometrie a materiály. Zdrojové meshe sa neuvoľňujú.
Pokojná scéna neposiela opakované identické GPU snímky.

```sh
npm run lint
npm test
npm run test:api
npm run verify:layout
npm run verify:photoshooting -- "path/to/vehicle.yft" "path/to/vehicle.ytd"
npm run verify:photo-angles -- "path/to/vehicle.yft" "path/to/vehicle.ytd"
```

Skutočné vozidlá a PNG zostávajú v ignorovanej `.local/photoshooting-verification/`;
prenosné záznamy sú v `specs/004-photoshooting/validation.md`, `specs/005-detailing-garage/validation.md`
a `specs/006-luxury-photo-rendering/validation.md`.

Oprava zakrytých kamier a súvisiace doladenie sú zaznamenané v
[photoshooting-camera-visibility](../.specify/bugs/photoshooting-camera-visibility/test.md).
Samostatné fyzikálne 4K overenie možno spustiť cez
`npm run verify:offline-photo -- vehicle.yft original.ytd --rear` po nastavení Cycles.
