# Advanced UV Template Editing

Pokročilý editor pridáva **existujúce skutočné plochy vozidla** do paint/livery mapy.
Mení natívne UV a priradenie existujúceho kompatibilného materiálu v YFT; nepracuje iba
s obrázkom šablóny. Pôvodný automatický template zostáva predvolený a bez kliknutia na
pokročilú úpravu sa jeho ostrovy neposúvajú ani neprebaľujú.

## Použitie

1. Importuj pôvodný YFT, celý YTD a skutočný hi partner, ak ho vozidlo má.
2. V **UV Template** zapni **Edit Template**. Pôvodný automatický template zostáva dostupný
   cez **Done editing**; hlavné rozhranie neobsahuje ručné UV súradnice.
3. Klikni na plochu vozidla priamo v 3D. Jej skutočný UV ostrov sa zvýrazní v 2D aj na
   zodpovedajúcich trojuholníkoch 3D meshu. Ostrov môžeš vybrať aj v 2D. **Frame selected**
   zväčší iba pohľad na výber, nemení UV ani PNG rozlíšenie.
4. Zvoľ **Move**, **Rotate** alebo **Scale** a ťahaj ostrov myšou. Rotácia a mierka pracujú
   okolo stredu výberu; Shift prichytáva rotáciu po 15°. Skutočný GPU UV buffer sa mení ihneď,
   bez opakovaného vytvárania celého vozidla. **Cancel changes** vráti rozpracované UV presne.
5. **Save UV changes** zapíše iba UV vrcholy vybraných natívnych trojuholníkov, nezávisle otvorí
   nový YFT cez CodeWalker.Core a importuje ho workerom do 3D. Prirodzené Half2/Float2 zaokrúhlenie
   sa prejaví v znovu načítanom modeli aj šablóne. Artwork, vrstvy a všetky položky YTD zostávajú.
   Export rozpracovaného neuloženého návrhu sa odmietne; najskôr ho ulož alebo zruš.
6. Pre existujúcu nenalakovanú plochu rozbaľ **Add selected surface to paint texture**.
   Editor ukáže všetky diely jej natívnej komponenty a kompatibilný cieľ. Použije voľné miesto
   odvodené zo skutočných trojuholníkov; pôvodné ostrovy sa neprebalia. Projekcia je explicitná
   voľba. Chýbajúca geometria, kanál či požadované rozdelenie meshu sa nevymýšľajú.
7. **Export vehicle** otvorí **Advanced UV — Validated native edits**. Vyber textúry,
   ktoré sa majú zapísať do plného YTD. ZIP obsahuje skutočne upravené dodané modely,
   YTD, zhodné UV templates, livery PNG a obe validačné správy.

**Restore original model UVs** vráti pôvodné UV a materiálové priradenia. Artwork zostáva
načítaný. Nový nezávislý import modelu začne novú session. Pri dodanom YFT/hi páre prepínač **Model**
zobrazí každý súbor osobitne; upravujú sa len explicitne vybrané ostrovy zobrazeného modelu.
Neupravený partner je v reporte označený ako zachovaný, nie ako upravený.

## Čo je podporované

| Úprava | Stav |
| --- | --- |
| Existujúca komponenta, existujúci Half2/Float2 UV kanál | Natívny zápis s nezávislým overením. |
| Presun/rotácia/mierka samostatného ostrova | Presné pôvodné natívne face IDs; iba vybrané vrcholy, materiál bez zmeny. |
| Existujúci paint shader v rovnakom shader group s kompatibilnými vertex atribútmi | Natívna zmena ShaderMapping pre zvolenú komponentu. |
| Umiestnenie komponenty do voľnej oblasti existujúcej textúry | Bez prebalenia ostatných ostrovov. |
| Dodaný base/hi pár | Každý súbor a jeho konkrétne úpravy sa overujú osobitne. |
| Pôvodné iné textúry/mipy/metadáta | Zachovanie cez existujúci YTD writer a inventár hashov. |
| Nové 3D diely/topológia, nové UV kanály, klonovanie shaderov | Nepodporované, nevytvára sa náhradný YFT. |
| Nezávislá úprava zdieľaného vertex bufferu | Odmietnutá, vyžadovala by rozdelenie natívnej geometrie. |
| Ostrov zdieľajúci natívne vrcholy s nevybranými plochami | Odmietnutý, vyžadoval by doplnenie UV švu. |
| Rotácia UV s naviazanou normálovou mapou | Odmietnutá bez regenerácie tangentov; presun a kladná jednotná mierka ostávajú. |
| Šifrované alebo iné nepodporované resource/deklarácie | Odmietnuté s konkrétnym dôvodom. |

Editor nevymyslí geometriu, ktorá v pôvodnom aute chýba. Existujúce zrkadlené/prekrývajúce
UV môžu používať rovnaké pixely; editor na to upozorní. Projekcia nie je všeobecný unwrap so zavádzaním nových
švov a duplikovaním vrcholov. Ak cieľový materiál potrebuje chýbajúci kanál, nie je ponúknutý
ako podporovaný. Chýbajúci hi súbor sa nikdy negeneruje ani nenahrádza kópiou base.

## Zápis a overenie

`server/nativeUv.ts` zachová pôvodný RSC7 header, veľkosti segmentov, adresy a celú
neznámu resource štruktúru. Mení iba deklarované UV bajty použitých vrcholov a konkrétny
ushort v natívnom ShaderMapping. Nepoužíva `YftFile.Save()` ani neserializuje náhľadový mesh.
Všetky bajty mimo povolených rozsahov sa musia zhodovať s originálom; report obsahuje ich
vstupný a výstupný hash. Originály sa nemenia, operácie sa prehrávajú vždy z nich.

CodeWalker.Core nezávisle poskytuje pôvodné buffery/priradenia, znovu otvorí výsledok a
overí zhodu UV, textúrového priradenia, počtu geometrických blokov a skeletonu. Pri exporte
server zmeny prehrá znova z originálov, porovná fingerprint s aktuálnym 3D modelom a použije
existujúce kontroly YTD a template pixelového mapovania. `native-uv-report.json` zaznamenáva
všetky upravené/neupravené modely, presné operácie, zhodu nedotknutých dát a hranice writeru.
`validation-report.json` obsahuje aj úplný inventár textúr a externé referencie.

**Offline overenie nie je test v OpenIV, CodeWalker GUI ani FiveM runtime.** Ich stav zostáva
`not_run`, pokiaľ sa skutočne nevykonajú. ZIP je aktualizácia existujúceho vozidlového resource;
ponechaj jeho pôvodný manifest, handling, meta súbory a zdieľané herné slovníky.

## Setup a kontrola

Po aktualizácii spusti `START-WINDOWS.cmd` alebo `scripts/setup-asset-export.ps1`, ktorý
obnoví read-only natívny inspector. Okrem protokolu 2 sa kontroluje
`.local/asset-export-cli/native-uv-layout-version.txt` vo verzii 1.

```sh
npm run lint
npm test
npm run test:api
npm run verify:advanced-uv -- cesta/auto.yft cesta/auto.ytd
npm run verify:visual-uv -- cesta/auto.yft
npm run verify:advanced-uv:browser -- cesta/auto.yft cesta/auto.ytd
```

Prvý natívny skript prijíma aj tretí argument so skutočným `_hi.yft`. Browser skript potrebuje
bežiaci lokálny dev server. Overuje kliknutie v 3D, živú zmenu GPU UV, zrušenie, uloženie,
export, zachovanie artworku/YTD inventára a presné obnovenie pôvodnej šablóny.
