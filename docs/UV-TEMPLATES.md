# UV šablóny vozidiel

## Použitie

1. Importuj pôvodný `.yft` a jeho `.ytd` alebo `.dds` textúru.
2. Otvor **UV Template**. Predvolený náhľad zobrazuje iba obrysy skutočných UV ostrovov na bielom podklade.
3. Vyber **Livery texture**. `rav4pz` používa `remap` a `remap_r`; každý má vlastnú šablónu. Interiér, sklo a ostatné nepolepové materiály sa neponúkajú.
4. Vyber **Original**, **2048 px** alebo **4096 px**, biele alebo transparentné pozadie a klikni **Export Template PNG**. Original používa oba rozmery príslušnej textúry. Pri samostatnom importe modelu sa predvolí 2048 × 2048.
5. Prepínač **Existing livery** ukáže načítaný polep príslušnej textúry. Export šablóny ho nemení ani nenahrádza v 3D.
6. Voliteľné farebné obrysy, spoľahlivo identifikované názvy panelov a samostatný PNG s vodidlami sú v zbalenom **Optional guides & diagnostics**.
7. Hotový PNG vráť cez hlavný import pri zvolenom livery cieli. Celý hárok má súradnice 0–1 a bez ručných transformácií sedí na pôvodné UV.

**Technical Wireframe** zobrazuje všetky hrany trojuholníkov. Slúži na diagnostiku. Prepnutie režimu ani export nemenia UV modelu.

Pre civilné vozidlo bez vyhradenej textúry polepu ponúkne **Body UV map** pôvodné UV obrysy
bežnej textúry karosérie alebo UV kanál samotnej karosérie. Je to referenčný PNG a jeho výber
nepridáva do YFT/YTD textúru polepu. Pri zdieľanej alebo opakovanej textúre môže viac dielov
používať rovnaké pixely. Pri nedostatočnom pôvodnom mapovaní ponúkne **Generate Body Template**
šesť projekcií existujúcej lakovanej geometrie. **Export Mapped OBJ + PNG** obsahuje karosériu
s novými súradnicami, jej materiál a zhodnú šablónu. Pri použití v GTA vyžaduje pôvodný YFT
samostatné nasadenie nových UV a kompatibilného materiálu. Plochy v jednej projekcii môžu
zdieľať pixely. Civilná 407 SW s pôvodným `vehicle_paint1` bola overená touto cestou.

**Body Height Guide** je priesečnica skutočných mesh trojuholníkov s vodorovnou rovinou vo výške 62 % výšky vozidla. Pomáha zarovnávať grafiku; nepredstavuje automaticky rozpoznanú fyzickú hranu karosérie. Je voliteľná a neovplyvňuje UV.

## Výber a pôvodné mapovanie

Kliknutie na vozidlo v 3D priradí zasiahnutý trojuholník k jeho pôvodnému mesh dielu a UV ostrovu. Náhľad zvýrazní skutočnú plochu trojuholníkov; export zvýraznenie neobsahuje.

UV panel slúži na šablóny. Neobsahuje maliarske nástroje, predvoľby polepov, pečenie šablóny na vozidlo ani automatické rozbaľovanie a prebaľovanie UV. Tvorba vrstiev zostáva v samostatnom AI štúdiu. Jednotlivé materiálové textúry majú v 3D vlastné plátna.

Pri vybranej ploche so zdieľanými alebo prekrývajúcimi sa UV sa zobrazí stručné upozornenie. Celoplošný PNG ovplyvní všetky plochy, ktoré jeho pixely používajú. Rovnaké UV na nezávislých textúrach nezdieľajú pixely.

Import bez UV zostáva bez UV. Automatický generátor náhradných 5-panelových/van atlasov bol odstránený. Import YTD už neprepisuje klasifikáciu materiálov importovaného modelu.

## Príčina pôvodného výsledku a oprava

- Pôvodná cesta používala kreslenie trojuholníkov a heuristiky zhlukovania/zaokrúhľovania UV. Nové ostrovy spája iba spoločná mesh hrana s rovnakými UV na oboch koncoch. Vnútorné hrany ostávajú v dátach pre diagnostiku, v Clean Template sa nekreslia.
- Shader parameter hashes v RSC7 boli čítané hneď za deskriptormi. Vektorové dáta vložené medzi deskriptormi a hashmi posúvali ich skutočnú polohu. Výsledkom bola chybná väzba materiálov a nesúvisiace meshe v polepe.
- Opravená je tabuľka veľkostí natívnych vertex komponentov, vrátane Half2/Float2 UV, a zachovanie identity UV0/UV1. Parser nevyberá kanál podľa toho, ktorý vyzerá ako krajšia šablóna.
- Prekrytie sa potvrdzuje prienikom trojuholníkov s nenulovou plochou. Obdĺžnikové hranice slúžia iba na rýchle vyradenie kandidátov. Zhodné hrany a dotyky bodov nie sú prekrytie plochy.
- Export a editor používajú rovnaký renderer. Výber textúry nikdy nepresmeruje prázdny výsledok na iný materiál. UV sa neposúvajú, nebalia ani nezaokrúhľujú.

Binárne rozloženie je porovnané s primárnym zdrojom [CodeWalker Drawable.cs](https://github.com/dexyfex/CodeWalker/blob/master/CodeWalker.Core/GameFiles/Resources/Drawable.cs) a [VertexType.cs](https://github.com/dexyfex/CodeWalker/blob/master/CodeWalker.Core/GameFiles/Resources/VertexType.cs).

## Overenie

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run test:api
npm.cmd run verify:uv -- "C:\cesta\rav4pz.yft" "C:\cesta\rav4pz.ytd"
npm.cmd run verify:import -- "C:\cesta\rav4pz.yft" "C:\cesta\rav4pz.ytd"
```

Posledný príkaz vyžaduje skutočne extrahovanú RSC7 geometriu. Procedurálnu rekonštrukciu odmietne. Do ignorovaného `.local/uv-verification/` uloží bielu a transparentnú šablónu, guide overlay, wireframe a `report.json`. Zdrojové súbory neupravuje.

Na lokálnom `rav4pz.yft` + `rav4pz.ytd` bolo overených 130 pôvodných nekoliesových mesh dielov a 1 339 824 UV vertexov 3D scény. Cieľ `remap` obsahuje 25 204 trojuholníkov a 153 komponentov; `remap_r` obsahuje 2 699 trojuholníkov a 59 komponentov. Pôvodná textúra `remap` má 4096 × 4096 px. Exportovaný biely PNG sa po importe zhoduje pixel po pixeli. Na 32 vnútorných hranách skutočného modelu je overené, že v Clean Template chýbajú a v Technical Wireframe sú prítomné.

Regresné testy navyše pokrývajú UV švy pod veľkosťou pixela, rozdelené normály, zrkadlenie a prekrytie, nejednoznačnú topológiu, chýbajúce UV, materiálové domény, orezanie vrstiev a neštvorcové rozmery.

PNG artefakty sú vizuálne skontrolované. `verify:import` dopĺňa test celej aplikácie v izolovanom headless Edge: import oboch skutočných súborov, kliknutie počas spracovania, UV editor, pôvodné rozmery PNG, zrušenie a neprítomnosť nezachytených chýb. Používa softvérový WebGL a ukladá screenshoty do `.local/browser-verification/`. Neotvára bežný profil používateľa. Premenné `STUDIO_URL` a `BROWSER_CHANNEL` umožňujú iný lokálny server a nainštalovaný testovací prehliadač.

Pri zmene verzie po predchádzajúcom zaseknutí obnov stránku cez Ctrl+F5 a import zopakuj. Import beží vo workerovi, stav je v spodnom paneli a **Cancel Import** ukončí rozpracovanú úlohu.

## Úplnosť geometrie a audit

Pri kontrole `rav4pz` boli nájdené dva diely `chassis` s materiálom `remap`, ktoré import omylom vyradil podľa názvu kosti: 2 536 + 4 112 = 6 648 trojuholníkov. Rozhoduje skutočný natierateľný materiál, nie názov jeho skeletonového úchytu. Nenatierateľné shadery interiéru, svetiel a skla zostávajú vyradené.

Zdieľaný vertex buffer neznamená rovnakú geometriu. Deduplicita zahŕňa index buffer, materiál, vertex deklaráciu a kostnú paletu. Podobný obalový kváder už nevyradí celý diel. LOD sa vyberá podľa overených pointerových zoznamov `DrawableBase` / `DrawableModelsBlock` z [CodeWalker Drawable.cs](https://github.com/dexyfex/CodeWalker/blob/master/CodeWalker.Core/GameFiles/Resources/Drawable.cs). Neznáma príslušnosť k LOD sa zachováva; parser stále nenahrádza úplný fragmentový graf Sollumz/CodeWalker.

Obrys sa určuje pre každú spoločnú hranu osobitne. Spojenie cez inú cestu nevymaže UV prehyb. Zrútený UV trojuholník s presne nulovou plochou zostáva započítaný a dostupný v Technical Wireframe, ale netvorí samostatný natierateľný obrys. Susedná platná hrana sa zachová. Rôzne zdrojové plochy so zhodnými UV hranami zostávajú rozlíšené v topológii; renderer iba neopakuje rovnaký ťah. Súradnice sa nezaokrúhľujú a nezvárajú podľa veľkosti pixela.

`verify:uv` vytvorí aj `geometry-audit.md` a `geometry-audit.json` v `.local/uv-verification/`. Záznam obsahuje počty pred natívnym filtrovaním, LOD členstvo, počty každého zdrojového dielu, presné indexy vyradených trojuholníkov a dôvody, chýbajúce/neplatné UV, otvorené mesh hrany, švy, nemanifoldné hrany, zrútené UV a orezanie na okraji textúry. Nesúvisiace materiály majú dôvod `different_texture_target`; diely bez priradenej textúry `no_texture_assignment`. Nevytvárajú sa im vymyslené názvy textúr.

Na skutočnom súbore je overených 94 natívnych geometrických referencií / 432 808 trojuholníkov pred inštanciovaním kolies, bez vyradenia natívnej geometrie. V šablónach je `remap` 25 204 / 25 204 a `remap_r` 2 699 / 2 699 zdrojových trojuholníkov. Žiadne UV týchto cieľov neležia mimo textúry a obrysové grafy nemajú vrcholy nepárneho stupňa. Pôvodný mesh obsahuje otvorené hrany a 5 556 (`remap`) / 48 (`remap_r`) trojuholníkov so zrútenými UV; nedokresľujú sa im náhradné plochy. Testy orezania navyše kontrolujú prechod hrany cez hranicu textúry bez falošného uzatváracieho rámika či zabalenia UV.

Overenie tejto opravy nepoužíva panelové popisy. Biely aj transparentný PNG majú pôvodné rozmery 4096 × 4096 a biely PNG sa znovu importuje pixelovo zhodne. Na 32 vnútorných hranách skutočného modelu sa kontroluje rozdiel medzi Clean Template a Technical Wireframe.

## Materiál určuje UV kanál

### Detail dielu a farba samostatného materiálu

V **Surface detail & material color** vyber skutočný mesh (alebo ho označ v 3D). **Zoom to this surface** zväčší iba jeho existujúce UV v náhľade; **Show full template** obnoví atlas. Export zostáva celý a zhodný byte po byte aj po priblížení. Detail nepremiestňuje ostrovy ani nevytvára nové UV, takže drobné zadné diely možno skontrolovať bez zmeny mapovania. V obrázku nepribúdajú textové anotácie.

Predný nárazník nemusí používať hlavný polep. Panel ukáže jeho skutočný materiál, názov textúry, rozmery a všetkých používateľov. Pri podporovanej bežnej diffuse textúre možno použiť **Apply solid color to shared texture**: ide o explicitnú výmenu celej textúry za nepriehľadnú jednoliatu farbu. Zmení sa každý mesh odkazujúci na tento názov. Nie je to nezávislé premapovanie nárazníka. Sklo, svetlá, vnútorné špecializované shadery, kolesá a textúry zdieľané s nimi sa touto funkciou nemenia. Pôvodná klasifikácia mesh materiálov zostáva nezmenená.

Zmenená spoločná textúra sa zobrazí a predvolene vyberie v **Export Ready-to-Paint** s označením **Shared color** a zoznamom dotknutých dielov. Dá sa odškrtnúť hlavný polep a exportovať iba túto farbu. Výstupný YTD stále obsahuje celý pôvodný slovník. Výmena dostane `usage: shared_material_color`, RGB farbu a `affectedParts` v reporte; ostrovy jej samostatnej textúry vychádzajú iba zo skutočných súradníc. Na export sa nepoužijú vrstvy polepu ani diagnostické mriežky.

Na AMG zadný cieľ `Untitled-3` už obsahuje `boot` (2 561 trojuholníkov) aj lakovanú časť `bumper_r` (4 594). Predný `bumper_f` používa 4 × 4 textúru `dinghyblack` zdieľanú s `bodyshell`: spolu 31 172 trojuholníkov. Všeobecná logika tieto väzby číta z importu, neobsahuje názov auta ani textúry. Test `verify:surfaces` overuje zadný detail, identický plný PNG po zoome, viditeľnú zmenu farby v reálnom 3D náhľade a natívny export. YFT zostáva byte-identický; pri výmene iba tejto farby sa zachová zvyšných 195 z 196 textúr vrátane hlavného polepu a jeho mipov.

Pridanie nárazníka do hlavného atlasu alebo jeho nezávislé prelakovanie pri zdieľaných textúrach potrebuje skutočnú úpravu UV/material assignment v YFT. Režim B je naďalej vypnutý; nástroj takúto zmenu nesimuluje prekreslením PNG.

Predvolený výber je `material`, nie globálne UV0 ani odhad podľa vzhľadu atlasu. Parser prenáša `textureSampler` a `textureUvChannel` cez surový mesh, importované diely a Three.js geometriu až do UV analýzy a exportu. `DiffuseSampler` a `DiffuseSampler2` môžu na tom istom aute používať rôzne kanály. Význam samplerov vychádza z [definícií shaderov Sollumz/szio](https://github.com/Sollumz/szio/blob/main/src/szio/gta5/Shaders.xml). Samotná prítomnosť druhého samplera neprepne textúru naviazanú na prvý sampler.

`crafter_sign_1` je na skutočnom Crafteri naviazaný na `vehicle_paint3` / `DiffuseSampler2`, teda UV1. Predchádzajúci náhľad aj šablóna používali UV0; tým sa grafika kapoty premietala na bok a strechu. Opravená šablóna používa UV1, obsahuje všetkých 106 843 trojuholníkov v 93 komponentoch a zachováva 2048 × 2048. `belkablack` a `autoformstuff` zostávajú na UV0. RAV4 používa pre `remap` aj `remap_r` `DiffuseSampler` / UV0; jeho počty a rozloženie sa nemenia.

UV0 a UV1 sa neprehadzujú ani neupravujú v zdrojových poliach. Explicitná číselná voľba zostáva dostupná diagnostickým funkciám. Meshe s odlišnou dostupnosťou kanálov sa nespájajú do jedného UV poľa. Chýbajúci alebo nefinitný UV1 požadovaný materiálom spôsobí chybu importu pred zmenou scény; nenahradí sa UV0. Shader požadujúci zatiaľ nepodporovaný UV2 sa tiež odmietne s konkrétnou chybou.

`verify:models` nezávisle číta pozície, indexy, UV0 aj UV1 z pôvodných deklarovaných bufferov a porovnáva ich bitovo po trojuholníkoch. Pri Crafteri sú aj dlhé šikmé obrysy v `bodyshell_81` súčasťou pôvodného UV1: napríklad trojuholníky 7663, 7664 a 8592 spájajú platné UV s bodom `(1.401298464324817e-45, 1)`. Ich 3D plochy sú nenulové. Nejde o novo vytvorenú trianguláciu; bez zmeny pôvodného mapovania ich nemožno svojvoľne skryť alebo prekresliť.

## Overenie rôznych vozidiel

```powershell
npm.cmd run verify:models -- "C:\cesta\crafteraf1.yft" "C:\cesta\rav4pz.yft"
$env:VERIFY_OUTPUT_DIR = '.local/uv-verification/crafteraf1'
npm.cmd run verify:uv -- "C:\cesta\crafteraf1.yft" "C:\cesta\crafteraf1.ytd"
```

`verify:models` preverí každý zachovaný trojuholník podľa pôvodnej pozície, indexov a materiálu; nezávisí od rovnakého počtu dielov, UV rozlíšenia ani názvu vozidla. `crafteraf1` má 88 explicitných geometrických referencií, 308 602 zdrojových trojuholníkov, 102 kostí a šesť vertexových rozložení. Po rozdelení podľa kostí a inštanciovaní kolies má scéna 177 dielov / 320 026 trojuholníkov. `rav4pz` má 432 808 zdrojových trojuholníkov, sedem rozložení a zachováva 134 dielov v scéne.

Pomocný počet trojuholníkov môže byť nulový; indexový buffer stále určuje úplnú geometriu. Parser kontroluje explicitné väzby, počty indexov, stride a deklaráciu kanálov. Už nikdy nepáruje osamotené vertexové a indexové buffery podľa poradia ich nájdenia. Neplatné alebo nepodporované dáta sa odmietnu pred zmenou scény. Procedurálne ukážky majú vlastný explicitný marker.

Šablóna Craftera pre `crafter_sign_1` obsahuje 106 843 / 106 843 trojuholníkov, bez vyradenia; pôvodné rozlíšenie YTD je 2048 × 2048. Spätný import PNG je pixelovo zhodný. Prehliadačové testy čítajú názvy a rozmery textúr zo skutočného modelu/slovníka. Voliteľný tretí argument `verify:import` je iný YFT: overuje výmenu vozidla bez ponechania textúr a UV cieľov predchádzajúceho auta. `VERIFY_OUTPUT_DIR` oddeľuje výstupy jednotlivých vozidiel. Test najprv dokončí úvodný softvérový WebGL frame a až potom meria reakciu UI počas worker importu; limit interakcie zostáva tri sekundy.

`VERIFY_CAPTURE_VIEWS=1` pridá zábery boku a strechy cez existujúce menu View. Produkčné zostavenie počas bežiacej prehliadačovej kontroly nemeňte: nový build odstráni staré hashované súbory workerov, na ktoré už otvorená stránka odkazuje. Použite stabilné zostavenie na samostatnom porte.
