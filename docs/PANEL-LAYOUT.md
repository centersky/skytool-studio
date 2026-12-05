# Nastaviteľné panely

- **Model, UV Editor, Materials, Lights, Photoshoot** menia kontext nástrojov, nie dáta projektu. Livery je na žiadosť používateľa dočasne vypnuté. Rovnaký 3D viewport zostáva pripojený; UV návrh, história, materiály, svetelné nastavenia a rozbehnuté offline fotenie sa pri prepnutí nemažú.
- Pravý dok vždy spája **Scene Outliner** a kontextové **Properties**. Jeho ikona vpravo hore ho skryje/zobrazí. Lights a Photoshoot majú svoje ovládanie pod Outlinerom. UV Editor otvára 3D/UV delenie priamo.
- **File** obsahuje import, účet vpravo hore Studio Credits a **Export vehicle** vpravo dole natívny export. Šípka vedľa exportu sprístupní GLB, OBJ, XML metadata, PNG a DDS. Sekundárne File exporty zostávajú kompatibilné.
- Karty sa ovládajú aj šípkami vľavo/vpravo a Home/End. Tab presunie fokus ďalej; skratka Tab na zmenu režimu zostáva vo viewporte. Presun medzi kartami obnoví jeho vlastný režim, nástroj a kartu Properties. Nedokončené UV sú viditeľné aj cez **Unsaved UV** v spodnom riadku a export ich naďalej odmietne.
- Ťahaj zvislú čiaru medzi 3D pohľadom a pravým panelom, prípadne medzi UV/AI editorom a jeho susedom.
- V pravom paneli vodorovná čiara medzi Outliner a Properties mení ich vzájomný pomer.
- Zoznam textúr, zoznam materiálov a obrázkový Preview majú vlastnú spodnú deliacu čiaru. Zväčšenie posunie ovládanie pod nimi; dlhší obsah zostáva dostupný posúvaním.
- Dvojklik alebo kláves Home na deliacej čiare obnoví predvolený rozmer. **View → Reset Panel Layout** obnoví aj rozmery momentálne skrytých panelov.
- Po zameraní čiary klávesom Tab fungujú príslušné šípky; Shift zväčší krok z 10 na 40 px.

Rozmery sa ukladajú do localStorage daného prehliadača a adresy stránky, nezávisle od importovaného vozidla. Šírky na širokej obrazovke a výšky na úzkej obrazovke sa ukladajú samostatne. Pri zmenšení okna sa panely automaticky obmedzia na dostupný priestor; po zväčšení sa vráti preferovaný rozmer. Na šírkach pod 768 px sú editory pod sebou a deliace čiary menia výšku. Spoločne ponechávajú aspoň 20 % pracovného priestoru 3D pohľadu. Importy, UV súradnice a exportované textúry nezávisia od rozloženia.

Implementácia: `src/components/ResizablePanels.tsx`, CSS v `src/index.css`, zapojenie v `App.tsx` a `BlenderToolPanels.tsx`. Pointer capture udrží ťahanie aj mimo deliacej čiary. Existujúci ResizeObserver 3D rendereru prispôsobí canvas novému priestoru.

Pri bežiacom serveri použi `npm run verify:layout`. Izolovaný headless Edge overuje ťahanie, klávesnicu, posun susedov, obnovenie stránky, skrytie/zobrazenie, reset aj skrytých nastavení, šírky 1600/900/600 px, neprekrývanie editorov a rozmery WebGL canvasu. Screenshoty a report sú pod `.local/layout-verification/`; `VERIFY_OUTPUT_DIR` mení výstup a `STUDIO_URL` adresu servera.

Kontrola na skutočnom `testamg/g65amg.yft` + `g65amg.ytd` (23. 10. 2026) po importe zachovala všetkých 196 položiek v editore. Export PNG pred a po úprave šírky pravého panela, pomeru Outliner/Properties, výšky zoznamu a náhľadu bol zhodný byte po byte; prehliadač nehlásil chyby. Táto kontrola rozloženia nevykonávala nový natívny export ani FiveM runtime test.

Nové prepínanie: `npm run verify:workspaces` overí päť dostupných kariet, blokovanie pozastaveného Livery, nezmenený stav a presné UV exportovaného glTF testu. Voliteľné argumenty YFT/YTD zapnú kontrolu skutočného UV návrhu; `VERIFY_OUTPUT_DIR` oddeľuje reporty. Historické overenie šiestich kariet: `specs/011-vehicle-workspaces/validation.md`; pozastavenie Livery: `.specify/maintenance/pause-livery.md`.
