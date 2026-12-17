# Emergency Lights

Panel zobrazuje výber svetiel a pôvodných skupín, farbu, živý náhľad, Flash controls,
Save/Load configuration, Reset preview, Apply light changes a Export. Chýbajúce a nepodporované systémy sú v Support & detection details;
detail konkrétnej väzby je v tooltipe riadku. Zdieľaní používatelia a potvrdenie spoločnej
zmeny zostávajú dostupné. Kontroly exportu aj konkrétne chyby operácií sú zachované.

**Emergency Lights** v hornej lište otvorí kompaktný nastaviteľný panel. Importuj pôvodný
YFT, prípadne dodaný hi partner, celý pôvodný YTD a dostupné `carcols.meta`,
`carvariations.meta`, `vehicles.meta` alebo ďalšie súvisiace UTF-8 META. Sken sa vykoná
automaticky po importe; **Rescan** zopakuje analýzu. Nová scéna odstráni predchádzajúce
metadata, výber aj farebné návrhy.

V karte **Convert** sa zaškrtnuté ELS diely zvýraznia v 3D aj cez kryt rampy. Štítok
`extra_8 → siren1` spája pôvodné číslo s cieľovým číslom konverzie. Zameriavač pri
riadku dočasne zobrazí samostatný diel aj bez zaškrtnutia. Štítky sledujú kameru
a zobrazujú sa na geometrii priradenej k presnej kosti. Neobjavia sa v exporte.
Klik na ELS svetlo v 3D otvorí kartu **Convert** a posunie zoznam na príslušný riadok.
Pri nezaškrtnutom diele sa zobrazí číslo, ktoré by dostal po zaškrtnutí.

Vyber svetlo kliknutím v 3D alebo zaškrtni jeho riadok. Shift-klik pridáva ďalší výber.
Klik na mesh môže prejsť cez priehľadný kryt, nie cez nepriehľadnú karosériu. Svetlá úplne
skryté v pôvodných krytoch vyber zo zoznamu. V 3D sa nekreslia kruhové markery. Použi názov farby
alebo picker a **Apply to selected**. **Reset colors** obnoví pôvodný náhľad.
Zdieľaná textúra alebo konfigurácia uvádza všetkých zistených používateľov a vyžaduje
potvrdenie spoločného rozsahu. Riadky s nepodporovanou väzbou vysvetlia dôvod.

Pod farebnými nastaveniami je **Live 3D preview**. **Turn lights on** rozsvieti skutočné,
presne naviazané emisívne meshe. Mäkká žiara vychádza zo skutočných spojených oblastí
emitera; bez META sa farba vzorkuje z jeho namapovanej textúry. Selektívny bloom zvýrazňuje
aktívne emitery bez zmeny expozície karosérie. **Preview brightness** (predvolene 2×)
mení iba intenzitu náhľadu, nikdy exportované RGB alebo natívnu konfiguráciu.
**Flashing** prehráva blikanie; **Steady inspection** svieti súvisle na kontrolu farby.
Prepnutie farby aj Solid/Rendered aktualizuje živý náhľad. **Turn lights off**, zatvorenie
panela, nový import a rescan obnovia materiály a odstránia dočasné efekty.

META `flashiness/sequencer`, `sequencerBpm` a `multiples` sa čítajú bez zmeny súborov.
Štúdiové časovanie číta 32-bitovú masku od najnižšieho bitu, jeden bit za beat × multiples.
Ide o označenú interpretáciu pre náhľad, nie o úplný GTA/ELS sequencer: rotácia, direction,
syncToBpm, shaderové vertex light ID a fotometria hry nie sú emulované. Bez platnej masky
sa použijú označené striedavé štúdiové pulzy. Namapovaná emisia zachová farbu
farebných texelov. Neutrálne LED prevezmú farbu nakonfigurovanej Non-ELS sirény
v náhľade LED aj žiary. Export naďalej používa pôvodné YTD a konfiguráciu META.
Bez dostupnej mapy zostáva obmedzený konfiguračný náhľad. Nevymýšľa sa červená/modrá
podľa názvu. Sklenené kryty a karoséria sa
nepreklasifikujú na emitery. Zdieľaný emitter mesh môže zlúčiť viac aktívnych záznamov.
Steady aj vypnutý náhľad po ustálení neposielajú opakované rovnaké GPU snímky.

Samotné prehrávanie nemení pôvodné archívy ani UV. Explicitné Flash controls sú samostatné exportovateľné návrhy. GLB odstráni dočasnú
žiaru/svetlá a obnoví pôvodné materiály v exportnej kópii; OBJ a natívne exporty nepoužívajú
animované materiály. Začiatočný stav je vždy vypnutý.

**Apply light changes** overí natívny patch a použije zmenené YFT, YTD alebo META na aktuálnom
vozidle. **Apply Non-ELS conversion** rovnako uloží konverziu do načítaného vozidla.
**Export vehicle** zabalí všetky už aplikované zmeny spolu so zdrojovými súbormi vozidla.
Šípka pri exporte obnoví predchádzajúci stav vozidla v rámci otvoreného projektu.
Pred aplikovaním dokonči rozpracovaný polep, UV alebo iné úpravy modelu a znovu načítaj
uložené súbory. Natívny patch sa stále dá používať cez API `changedFilesOnly` s overovacím
reportom `emergency-lights-report.json`.

## Čo sa zisťuje a zapisuje

- **Natívne svetlá YFT**: nezávislý CodeWalker číta existujúce `LightAttributes` a ich
  adresy. Ohraničený writer smie meniť len existujúce RGB/volume RGB polia. Nevolá
  `YftFile.Save()`. Po úplnej dekompresii porovná každý bajt mimo povolených rozsahov,
  zachová hlavičku a nezávisle otvorí výstup. Názov kosti sám nepotvrdzuje všetky lampy
  ako výstražné; bežné natívne svetlá môžu mať stav Unconfirmed role.
- **Sirény META**: presné `modelName` v `carvariations.meta` odkazuje cez `sirenSettings`
  na jediný pôvodný `Sirens/Item/id` v `carcols.meta`. Farebný návrh mení iba
  `sirens/Item/color` s pôvodným alpha bajtom. Flash controls menia iba explicitne vybrané
  existujúce flashiness sequencer/multiples, flash, intensity a prípadne setting-wide sequencerBpm.
  Ostatný text, poradie, extra, rotácia, skupiny, komentáre a nové riadky ostávajú pôvodné.
- **Appearance / YTD alebo embedded YFT**: samostatné riadky pre pôvodné farebné oblasti. Presné diffuse
  referencie a úplný natívny inventár musia dokázať všetkých používateľov. Podporované
  emisívne materiály aj lokálne sklenené kryty (vrátane `vehicle_lights`), interior2, mesh a badges musia ležať
  pri kanonickom siren emitteri: každý roh indexovaných Float3 bounds do 0,85 m od
  emittera, rozsah používateľa najviac 2,2 m. Chýbajúce pozície/UV0, paint shadery,
  bežné lampy, vzdialené použitia, nefarebné samplery, nejednoznačné slovníky a aliasy
  blokujú zmenu. Všeobecný Surface editor si zachováva pôvodné ochranné pravidlá.
  Blízkosť nepotvrdzuje funkciu každého krytu; celý spoločný rozsah vrátane displejov
  je uvedený a vyžaduje potvrdenie. Názvy textúr ani vozidiel sa nehádajú. SpecSampler
  môže zdieľať farebnú mapu iba pri dokázanom pôvodnom diffuse použití v tej istej
  ohraničenej núdzovej zostave; samostatné spec/bump/paint mapy ostávajú chránené.

**Vložené textúry YFT:** nezávislý inspector vyrieši každý sampler cez jeho pôvodný
ShaderGroup/TextureDictionary pred externým YTD. Rovnomenný modrý YTD nesmie zakryť
červenú vloženú mapu. Base/hi ciele sú samostatné, uvedené menom YFT a hromadný výber
červených zahrnie obidva. Writer mení iba podporované existujúce RGB endpointy/BGR
bajty v overených pixelových rozsahoch. Zachová každý iný dekomprimovaný bajt,
hlavičku, rozloženie, alfu/indexy, geometriu, UV, materiály aj sekvencie; oba výstupy
nezávisle otvorí. Nikdy nevolá YftFile.Save. Duplicitné názvy, pixelové aliasy a prekryv
s geometriou zmenu zablokujú. Nejde o všeobecný Mode B ani o zmenu Ready-to-Paint Mode A.

**Select red lights + appearance** vyberie pôvodné červené zdroje vrátane textúrových
oblastí a červených META/natívnych záznamov. Pri vypnutom zjednotení sa iné farebné rodiny nepremaľujú.
Viacero farebných úprav sa prehrá z rovnakého nemenného originálu bez kaskádovania.

**Match shade and brightness** je predvolene zapnuté. Preset Blue/Red/Amber/Green
prevezme dostatočne výrazný a zastúpený pôvodný odtieň cieľovej farby z rovnakej
textúry. Tmavé neutrálne odlesky, ojedinelé pixely a vzdialené odtiene sa nepoužijú
ako referencia. Partnerská textúra môže byť zdrojom iba pri rovnakom pôvodnom
formáte, rozmeroch a mip počte, zhodnom modeli a skutočnej spoločnej siren kosti.
Rozdielne partnerské referencie sú nejednoznačné. Bez spoľahlivej referencie sa
použije zvolená RGB farba a report uvedie tento fallback. Vlastná RGB farba mimo presetov sa
neprepisuje automatickým výberom odtieňa.

Zjednotenie nastaví rovnaké RGB na vybranú zdrojovú aj existujúcu chromatickú cieľovú
rodinu v dotknutej textúre; farebné tieňovanie týchto oblastí sa tým sploští. Nevybrané
biele/čierne neutrálne oblasti zostávajú pôvodné. Explicitná samostatná úprava cieľovej
rodiny má prednosť pred automatickou normalizáciou. Alfa, indexy, geometria a META
sekvencie/BPM/intenzita ostávajú nezmenené: striedavé blikanie sa nesynchronizuje.
Vypnutie voľby obnoví pôvodný spôsob so zachovaním RGB jasovej modulácie.

Writer zachováva pôvodný formát, rozmery, počet mipov, metadata aj veľkosť resource.
Pri DXT3/DXT5 upravuje len RGB565 koncové farby existujúcich úplných blokov; alfa bloky
a indexy pixelov ostávajú byte-identické. Pri A8R8G8B8 mení iba BGR bajty. Režim bez
zjednotenia zachováva pôvodné maximum RGB jasovej modulácie. Režim zjednotenia používa
priamo referenčné RGB; nemení alfa masku ani nepridáva nový nepriehľadný náter.
Legacy chvosty mipov menšie než úplný kompresný blok zostávajú pôvodné a report uvádza
ich nezmenený počet bajtov. Nepodporované neblokové rozloženia mipov sa odmietajú.
Náhľad dekóduje zmenené pôvodné bloky, bez úpravy alfa masky a bez zásahu do hlavného polepu.

## Hranice

### Flash controls a uložené konfigurácie

**Select group** vyberie všetky konfigurovateľné sirény, náhľadové emitery alebo pôvodný
`lightGroup` z META. Nevymýšľajú sa skupiny podľa polohy/názvu. Riadok sirény má vlastné
Enabled/Disabled; **Enable selected / Disable selected** ovláda celý výber alebo skupinu.
Zakázané svetlá zostávajú zhasnuté aj v Steady inspection. Pri spoločnej geometrii viacerých
sirén sa náhľad kombinuje na meshi; nemožno sľúbiť nezávislé podčasti bez pôvodnej samostatnej geometrie.

**Flash controls** podporuje Original, Single/Double/Triple flash, Steady a vlastnú
32-krokovú masku. **Together** skopíruje masku prvého vybraného svetla na celý výber a nastaví
nulovú fázu. **Alternating** použije rovnakú masku a oneskorí párne pôvodné
siren sloty o 8 krokov; predvoľby majú dve 16-krokové opakovania. **Phase** posunie masku
o 0–31 krokov bez zmeny identít. Pri vlastnej/pôvodnej maske výsledok závisí od jej bitov;
samostatná rovnaká fáza nezjednotí rozdielne masky ani multiples.
Vlastná maska, preset a Sync normalizujú flashiness multiples na 1; Original obnoví pôvodnú masku a multiples.

**Light brightness** mení pôvodnú siren intensity (0–8), odlišne od studio-only Preview brightness.
**Setting tempo** mení sequencerBpm (30–1200) celého pôvodného nastavenia vrátane ďalších sirén,
head/tail sekvencií a jeho zdieľaných používateľov. Pôvodný timeMultiplier sa zachová a číta v náhľade.
Farebné Match shade and brightness nemení tieto časovacie nastavenia.

Zápis vyžaduje pôvodný neotáčavý (`rotate=false`), BPM synchronizovaný flashiness
(`syncToBpm=true`) s platnými existujúcimi flash, sequencer, multiples, intensity, BPM a
timeMultiplier atribútmi, najviac siren1–siren20. Chýbajúce atribúty sa nevytvárajú.
Tempo je dostupné iba pre celé podporované nastavenie. Nezávislý CodeWalker.Core reader
číta upravené carcols hodnoty pred vydaním ZIP; pôvodné YFT/YTD sa nezávisle otvoria ako doteraz.
Export obsahuje aj samotné flash úpravy bez farebného návrhu. Vypnutie je nulová maska/intenzita;
zapnutie obnoví pôvodné alebo explicitne rozpracované hodnoty.

**Save configuration** uloží JSON vrátane farieb, flash návrhov, tempa a preferencií náhľadu.
**Load configuration** prijíma verziu 1 do 256 KiB len pri zhode fingerprintu celého pôvodného
súborového setu a platných existujúcich väzieb. Neplatný súbor sa odmietne celý. Prehrávanie sa
pri načítaní vypne a potvrdenie zdieľaných používateľov sa neobnovuje. JSON je štúdiový projekt;
FiveM používa skutočné exportované originálne META/YFT/YTD aktualizácie. Reset flash controls
obnoví pôvodný rytmus/jas/tempo, Reset colors pôvodné farby. Nový import alebo rescan zruší návrhy.

Overenie na skutočných originálnych súboroch:
`npm run verify:emergency-patterns -- base.yft hi.yft original.ytd carcols.meta carvariations.meta`
a `npm run verify:emergency-patterns:browser -- ...rovnaké súbory...`.
Výsledky a presné hranice sú v [008 validation](../specs/008-emergency-pattern-controls/validation.md).

Sken neznamená záruku identifikácie každého vlastného exportéra alebo riadiaceho skriptu.
`extra_1` nie je dôkaz výstražného svetla. Nepodporujú sa zmeny ELS/script controllerov,
natívnych shaderových konštánt, zabalených vertex light ID/farieb, pridávanie svetiel,
nové materiály, nové buffery ani geometria. Embedded YFT podporuje iba vyššie uvedený
ohraničený RGB zápis; pridávanie alebo prebaľovanie vložených textúr je nepodporované.
DXT1/BC7 nemajú v tejto funkcii overený zapisovač zachovávajúci alfa správanie. Chýbajúce
súbory a nejednoznačné väzby panel pomenuje; nevytvára náhradné sloty.

Bez zapnutého Live 3D preview META/natívne RGB mení návrh konfigurácie a farebný vzorník,
nikdy nepremaľuje materiál ani nevytvorí emisiu na skle. Uložený viditeľný povrch mení iba
Appearance rovnakou selektívnou operáciou ako export. Zachováva priehľadnosť, intenzitu
a vlastnosti materiálu. Presné RGBA bajty idú priamo do DataTexture bez zaokrúhľovania
nízkej alfy cez Canvas. Veľké BGRA textúry majú vzorkovaný náhľad najviac 1024 px;
natívne rozmery zostanú pôvodné. Komprimované zmiešané farby môžu ponechať drobné
farebné okraje; report uvádza pôvodné/výsledné počty pixelov a upozorní na zvyšok.
Bez presnej mesh väzby sa položka vyberá zo zoznamu.
Spotrebitelia zdieľaných nastavení v nedodaných resources sa nedajú odvodiť.

## Nastavenie a overenie

Aktualizuj adaptér cez `scripts/setup-asset-export.ps1` (PowerShell ExecutionPolicy
Bypass) alebo `START-WINDOWS.cmd`. Protokol 2 a UV layout 1 zostávajú; nový read-only
inspector má marker `emergency-lights-version.txt` = 2 a nezávislé čítanie META
`emergency-controls-version.txt` = 1. START-WINDOWS pri starom adaptéri vykoná prestavbu.
Binárky sú iba v ignorovanom `.local/`.

`npm run verify:emergency-lights -- vehicle.yft [vehicle_hi.yft] [original.ytd] [carcols.meta]
[carvariations.meta]` overuje skutočné dodané natívne súbory. Ak META nie sú dodané,
test pridáva výslovne označené generované regresné fixtures; nevydáva ich za pôvodné
nastavenie vozidla. `verify:emergency-lights:browser` overuje vlastné UI v izolovanom
headless Edge/SwiftShader. `verify:layout` preveruje existujúce splittery a reflow.

`npm run verify:emergency-playback:browser -- vehicle.yft [original.ytd]` overuje aktívne
emitery, zmenu stavu v čase, Steady idle, zmenu farby, shading, vypnutie a zatvorenie panela.
Používa skutočnú geometriu a explicitne generované regresné META, ktoré sa nevydávajú za
pôvodné nastavenie vozidla. Žiadny headless test nepotvrdzuje FiveM/ELS runtime.

`npm run verify:vehicle-preview -- vehicle.yft original.ytd` overuje import bez META,
transparentné decal vrstvy aj PNG, prepínanie cieľov, absenciu kruhových markerov,
vzorkované farby, jas, blikanie a opakované zapnutie/vypnutie bloom efektu.
Predvolene používa hardvérový Edge; `BROWSER_SOFTWARE_GPU=1` zvolí SwiftShader.

Súčasná lokálna vzorka `hazz/g65amg.ytd` má 195 textúr; test overil skutočný tint jednej
z nich a zachovanie ostatných 194 textúr,
ale neobsahuje natívne LightAttributes; skutočný YFT RGB zápis na tejto vzorke nie je
pokrytý. Presné výsledky a neuskutočnené kontroly sú v aktívnom feature validation.md.
Offline reporty neoznačujú OpenIV GUI, CodeWalker GUI ani FiveM runtime ako overené.

Report uvádza `colorMode`, `shadeMatch`, zdroj referencie a skutočne normalizované rodiny.
RGB565 môže referenciu zaokrúhliť na najbližší reprezentovateľný endpoint; zmiešané
bloky a pôvodné neúplné mip chvosty majú ďalej uvedené limity. Zhodné RGB nezaručuje
zhodné vnímané osvetlenie rôznych shaderov či externých controllerov. Náhľad používa
rovnaké referencie z celého originálu aj vtedy, keď je veľká textúra iba vzorkovaná.
API pole `matchShade` je voliteľné (legacy klienti zachovávajú pôvodné správanie);
nový klient vyžaduje inspection `shadeMatchingVersion: 1`, aby starý server neexportoval
iné dáta než náhľad. Overenie režimu umožňuje `MATCH_EMERGENCY_SHADE=1`.

`scripts/verify-emergency-appearance.ts <resource-dir> [expected-lens-texture]` prehrá
červenú na modrú cez skutočný export, nezávisle načíta inventár, porovná ostatné textúry
a YFT a dekóduje pôvodné/výsledné pixely. Oprava RAV4 a presné výsledky sú zaznamenané
v `.specify/bugs/emergency-visible-colors/test.md`.

`scripts/verify-emergency-embedded.ts <vehicle-dir>` overuje skutočné vložené RGB v
oboch YFT, všetky ostatné natívne bajty a nezmenené YTD/META. Samostatný
`scripts/verify-emergency-embedded-browser.ts <vehicle-dir>` používa pôvodné dodané
META a kontroluje presné zdrojové/opravené RGBA v GPU mapách, živú emisiu, export
oboch modelov a Reset. Klient vyžaduje inspection `embeddedTextureVersion: 1`;
starý server vyžaduje reštart a nový sken. Príčina AMG a overenie sú zaznamenané v
`.specify/bugs/emergency-embedded-textures/`.
