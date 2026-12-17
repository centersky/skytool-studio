# Ready-to-Paint Vehicle Export

Horné tlačidlo **Export Ready-to-Paint** otvorí export natívnych vozidlových assetov. Existujúci explicitný XML export zostáva exportom metadát; nevytvára binárny YFT.

## Režim A: pôvodné UV

Rovnaká pipeline obsluhuje ľubovoľný podporovaný import PC RSC7 vozidla; neobsahuje pravidlá podľa názvu testovacieho auta. Rozhodujú dáta mesh bufferov a skutočné referencie shaderov. Obe dostupné UV sady, viac textúrových cieľov, nezávislé YTD názvy a pôvodné rozmery sa vyhodnocujú pre každý import znova. Šifrované/poškodené súbory, nepodporované vertexové formáty alebo UV2 sa odmietnu, nie nahradia generickým vozidlom.

1. Importuj originálny `vehicle.yft`, prípadne aj jeho skutočný `vehicle_hi.yft`, a všetky potrebné YTD. Pri spoločnom importe sa v náhľade používa hi model, ale oba pôvodné buffery sa uchovajú. Samotný hi súbor na úplný export nestačí.
2. Pracuj s pôvodnými UV a správnym samplerom materiálu. Polep môžeš meniť cez PNG a vrstvy; úpravy geometrie, UV, shaderových alebo textúrových väzieb vyžadujú režim B.
3. Vyber textúrové ciele, rozlíšenie šablóny a biele/transparentné pozadie. Každý vybraný cieľ dostane vlastnú šablónu a polep. Ak cieľ nemá načítaný bitmapový zdroj, vytvorí sa základ aktuálnej farby laku s rovnakým rozlíšením 1024 × 1024 ako v náhľade; pred exportom ho skontroluj.
4. Server nezávisle znovu importuje pôvodný YFT a porovná SHA-256 aktuálnej geometrie, normál, indexov, UV0, UV1 a materiálových referencií s pôvodným modelom. Rozdiel spôsobí chybu bez stiahnutia náhradného pôvodného auta.
5. CodeWalker.Core otvorí zachované fragmenty a zapisuje YTD. Vybrané textúry sa zapíšu pod existujúcimi názvami. Ostatné textúry si po opätovnom otvorení zachovajú payload, rozmery, formát, mipmapy, usage a príznaky. Wrapper nevolá `YftFile.Save()`.
6. Nezávislá inštancia čítača CodeWalker.Core znovu otvorí výsledné YTD. Referencie shader/sampler/textúra sa porovnajú s importérom. CodeWalkerom dekódované UV kanály a vertexové dáta sa bitovo porovnajú s pôvodnými deklarovanými buffermi. Šablóna obsahuje skutočné UV vybraného cieľa zo všetkých dodaných YFT v páre.

YFT aj hi YFT sa do ZIP-u vložia pod pôvodnými názvami so značkou **SKYTOOL** v metadátach hlavného drawable. Ohraničený zápis značky zachováva pôvodné vertex a index buffery, UV, textúry, skeletony, kolízie, okná, extras aj LOD. Export používa skutočné natívne dáta. Dvojica musí mať zhodný hlavný skeleton. Report eviduje hash modelu pred značením aj po ňom.

ZIP obsahuje pôvodné názvy YFT/YTD, `*_template.png`, `*_livery.png`, `validation-report.json` a `README.txt`. PNG polepu je bezstratový pracovný zdroj. YTD obsahuje DXT5/BC3 verziu, preto sa RGB hodnoty môžu mierne líšiť. Report meria RGB/alpha RMSE voči PNG; súradnice a orientácia sa nemenia. Rozmery môžu byť aj nemocniny dvojky, pokiaľ sú násobkami 4 (4 až 4096 px); neprepočítavajú sa automaticky. Alpha-aware mipmapy sa zapisujú iba po poslednú úroveň, ktorej oba rozmery sú násobkami 4 a veľkosť presne zodpovedá legacy RAGE stride. Pre 1892 × 1420 to znamená jednu úroveň; nepíšu sa poškodené nižšie mipy. Ostatné textúry si zachovajú všetky pôvodné mipmapy. Šablóna sa automaticky nezapečie do polepu.

Existujúce názvy textúr sa nemenia. Zmena názvu referencie alebo livery uloženej priamo v YFT by vyžadovala úpravu modelu: režim A ju odmietne. Nejednoznačný cieľ vo viacerých YTD sa tiež odmietne. Vybraný cieľ bez použiteľnej UV plochy sa automaticky nerozbalí.

YTD nemusí mať rovnaký názov ako YFT: existujúci polep sa aktualizuje v slovníku, ktorý ho skutočne obsahuje. Ak model polep požaduje, ale YTD ho ešte nemá, pridá sa do dodaného vozidlového slovníka (zhodný názov vozidla, inak jediný dodaný YTD). Pri viacerých nejednoznačných slovníkoch treba importovať zamýšľaný slovník samostatne. Bez originálneho YTD je export štandardne vypnutý: vytvorenie nového `vehicle.ytd` vyžaduje explicitné **Create a new YTD**. Táto voľba nedokáže zachovať textúry, ktoré neboli dodané. Rovnako to kontroluje API cez `allowNewDictionary: true`. Report pri každom polepe uvádza konkrétny výstupný slovník. Pôvodné `vehicles.meta`/`txdName` zostávajú zodpovednosťou existujúceho resource.

Pri oprave existujúceho auta vždy importuj aj jeho celý pôvodný YTD a v exporte ponechaj zaškrtnutý iba vonkajší polep, ktorý chceš vymeniť. PNG šablóna zostáva samostatná; upravený PNG môžeš načítať pod rovnaký livery cieľ a potom použiť **Export Ready-to-Paint**. Export aktualizuje záznam v plnom slovníku. Report `dictionaries[].textureInventory` obsahuje všetky pôvodné/výstupné názvy, stavy `preserved`/`replaced`/`added` a SHA-256 payloadov vrátane mipov. Nezmenené textúry musia mať zhodný hash aj metadata; celý znovu zostavený YTD nemusí byť byte-identický archív.

Výslovne zmenené bežné spoločné diffuse textúry zo **Surface detail & material color** možno zahrnúť ako `surfaceColors` (názov → `#RRGGBB`). API znovu odvodí všetkých používateľov z pôvodného modelu, odmietne chránené shadery a kontroluje, že PNG je nepriehľadná jednoliata farba. Nepreklasifikuje materiály ani nemení YFT. Samostatná UV analýza takejto textúry používa iba existujúce buffery a slúži na účtovanie, nie na pridanie do hlavného polepu. Report uvádza `shared_material_color` a všetky dotknuté part IDs. Tieto zmeny sú stále bezpečný režim A; nezávislé priradenie novej livery k týmto dielom ostáva režimom B.

## Lokálny natívny nástroj

```powershell
npm.cmd ci
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup-asset-export.ps1
npm.cmd run dev
```

Setup stiahne .NET 8 SDK do `.local/dotnet`, ak nie je nainštalované systémové .NET, a zostaví adaptér z konkrétnej verzie CodeWalker.Core. Potrebuje internet pri prvom nastavení; export potom funguje lokálne bez API kľúča. Na inom PC sa setup spúšťa znova. Bez zostaveného nástroja je exportné tlačidlo v dialógu vypnuté s návodom na inštaláciu.

Po aktualizácii zo staršieho balíka spusti setup znova alebo použi `START-WINDOWS.cmd`: adaptér vyžaduje protokol 2 a read-only natívny UV layout inspector verzie 1. Štartovací skript staršiu verziu automaticky prestaví. Starý DLL bez kompatibilného protokolu sa nepoužije na export.

`ASSET_EXPORT_CLI` môže určiť inú absolútnu cestu k `AssetExportCli.dll`; `DOTNET_EXECUTABLE` cestu k hostiteľovi dotnet. Zdroj CodeWalkera je pripnutý na commit `485d56bec00262ed7fa472261cce7bbc6202b96e`; BCnEncoder.Net na `2.3.0`. Binárky ani stiahnutý zdroj CodeWalkera sa nepridávajú do repozitára. Podmienky a pôvod externých nástrojov sú v [tools/AssetExportCli/README.md](../tools/AssetExportCli/README.md).

API: `GET /api/vehicle-export/capabilities` rozlišuje `modeA`, podporované `advancedUv` a vypnuté všeobecné `modeB`. `POST /api/vehicle-export` prijíma obmedzený ZIP s pôvodnými assetmi, PNG a manifestom. `advanced_uv` zmeny prehrá z originálov a overí zhodu s aktuálnym náhľadom. `POST /api/advanced-uv` poskytuje natívnu inšpekciu a overený modifikovaný model pre preview. CodeWalker čítanie/YTD zápis bežia v oddelenom procese; výstup sa poskytne až po úspešnom overení a dočasné priečinky sa odstránia aj pri chybe.

## Čo je overené

Automaticky sa preveruje otvorenie v CodeWalker.Core, značka SKYTOOL, UV kanály, materiálové referencie, počet zahrnutých trojuholníkov, pôvodné rozmery, mipy, zachovanie nesúvisiacich textúr a dekódovaný polep. `scripts/verify-ready-to-paint.ts` vykoná skutočnú pixelovú zmenu na importe a kontroluje jej polohu aj kompresnú chybu vo výslednom YTD. `scripts/verify-ready-to-paint-browser.ts` preverí import, dialóg a stiahnutý ZIP cez reálne UI.

Skutočné testovacie vozidlá: `crafteraf1.yft/.ytd` (UV1, 2048 px, 106 843 trojuholníkov polepu) a `rav4pz.yft/.ytd` (UV0, dva 4096 px ciele: 25 204 a 2 699 trojuholníkov). Originálny samostatný hi partner nebol dodaný: testy si ho nevymýšľajú ani ho nekopírujú z base modelu pod iným názvom. Zostáva potrebné overenie konkrétnych pôvodných dvojíc s rozdielnymi LOD.

Tretí skutočný model `pajero1.yft` s odlišne pomenovaným `pajero.ytd` overuje chýbajúci polep `pajero_sign_1`: zachovanie 22 geometrických bufferov, UV1, všetkých 27 243 trojuholníkov cieľa a doplnenie novej 1024px textúry do existujúceho YTD. Nejde o kopírovanie UV ani livery z predchádzajúceho auta. Overovacie skripty prijímajú cesty ako argumenty a názvy cieľov čítajú z importovaného modelu.

`testamg/g65amg.yft` + `g65amg.ytd` odhalili dve hranice: YTD má 222 347 264 bajtov po dekompresii a 196 textúr, zatiaľ čo import mal limit 128 MiB a scan končil po 96 položkách. YTD teraz používa úplný deklarovaný pointer list a samostatný limit 512 MiB. Malé 4px textúry aj odlišné názvy zdieľajúce pixelový buffer sa zachovávajú. Zlyhanie importu už nevytvára fiktívne štyri sloty ani nevymaže predchádzajúci platný slovník. Vonkajší cieľ `Untitled-3` má 1892 × 1420 px a všetkých 40 099 trojuholníkov na pôvodnom UV0. Natívny round trip mení iba tento cieľ a overuje zachovanie ostatných 195 textúr. `VERIFY_TEXTURE_PRESERVATION=1` pridáva k browser QA odmietnutie exportu bez YTD, poškodený náhradný import a export/spätný import nového template PNG pred natívnym exportom.

**OpenIV GUI, CodeWalker GUI ani FiveM runtime nie sú súčasťou offline kontroly.** Report ich označuje `not_run`, nie „game-ready verified“. Zachovaj pôvodné `vehicles.meta`, `handling.meta`, `carcols`, `carvariations`, manifest a spoločné/herné slovníky. ZIP je aktualizácia vozidlových assetov existujúceho resource. Report uvádza aj nedodané externé textúrové referencie a hi partnera.

## Režim B: zámer a hranica implementácie

Všeobecné prepisovanie topológie zostáva vypnuté. Samostatné **Advanced UV Editing** už podporuje overené úpravy existujúcich UV a kompatibilných materiálových priradení v pôvodných RSC7 zdrojoch. Používa presné adresy z nezávislého inspectora a kontroluje všetky nedotknuté bajty; nevkladá normalizované náhľadové buffery do YFT. [Podporovaný rozsah, postup a overenie](ADVANCED-UV.md).

Hranice ďalšieho rozšírenia:

1. Nové švy a nezávislá úprava zdieľaných bufferov vyžadujú bezpečné rozdelenie VB/IB a zachovanie bone weights; aktuálny writer ich odmieta.
2. Nové UV atribúty, shadery a sampler alokácie vyžadujú samostatný natívny writer a nové dôkazy; existencia `YftFile.Save()` nie je dôkaz zachovania fragmentu.
3. Base/hi sa upravujú explicitne po konkrétnych komponentoch. Chýbajúci partner ani korešpondencia odlišných LOD sa nehádajú.
4. Každé rozšírenie musí nezávisle znovu otvoriť skutočné vozidlá, porovnať nedotknuté dáta a presne pomenovať podporované operácie.
5. OpenIV/CodeWalker GUI a FiveM runtime testy sú ďalšia vrstva overenia. Aktuálne offline validovaný modifikovaný YFT ich v reporte neoznačuje za vykonané.
