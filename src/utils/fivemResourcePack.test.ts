import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, strToU8 } from 'fflate';
import {
  buildFiveMManifest,
  deriveFiveMResourceName,
  packageFiveMResourceEntries,
  resolveFiveMDataFileType,
} from './fivemResourcePack';

test('deriveFiveMResourceName normalizes base and _hi.yft filenames safely', () => {
  assert.equal(deriveFiveMResourceName('police3.yft'), 'police3');
  assert.equal(deriveFiveMResourceName('police3_hi.yft'), 'police3');
  assert.equal(deriveFiveMResourceName('Mercedes Politi (ELS).YFT'), 'mercedes_politi_els');
  assert.equal(deriveFiveMResourceName('...yft'), 'skytool_vehicle');
});

test('resolveFiveMDataFileType recognizes standard GTA V metadata files', () => {
  assert.equal(resolveFiveMDataFileType('vehicles.meta'), 'VEHICLE_METADATA_FILE');
  assert.equal(resolveFiveMDataFileType('carcols.meta'), 'CARCOLS_FILE');
  assert.equal(resolveFiveMDataFileType('carvariations.meta'), 'VEHICLE_VARIATION_FILE');
  assert.equal(resolveFiveMDataFileType('handling.meta'), 'HANDLING_FILE');
  assert.equal(resolveFiveMDataFileType('police_carcols.meta'), 'CARCOLS_FILE');
  assert.equal(resolveFiveMDataFileType('custom_unknown.meta'), null);
});

test('buildFiveMManifest emits ordered files and data_file entries', () => {
  const manifest = buildFiveMManifest(['carvariations.meta', 'carcols.meta', 'vehicles.meta', 'handling.meta', 'carcols.meta']);
  assert.match(manifest, /fx_version 'cerulean'/);
  assert.match(manifest, /game 'gta5'/);
  assert.match(manifest, /'handling\.meta'/);
  assert.match(manifest, /data_file 'HANDLING_FILE' 'handling\.meta'/);
  assert.match(manifest, /data_file 'VEHICLE_METADATA_FILE' 'vehicles\.meta'/);
  assert.match(manifest, /data_file 'CARCOLS_FILE' 'carcols\.meta'/);
  assert.match(manifest, /data_file 'VEHICLE_VARIATION_FILE' 'carvariations\.meta'/);
  assert.ok(manifest.indexOf('handling.meta') < manifest.indexOf('vehicles.meta'));
  assert.ok(manifest.indexOf('vehicles.meta') < manifest.indexOf('carcols.meta'));
  assert.ok(manifest.indexOf('carcols.meta') < manifest.indexOf('carvariations.meta'));
});

test('buildFiveMManifest still emits valid stream manifest without META files', () => {
  const manifest = buildFiveMManifest([]);
  assert.equal(manifest, "fx_version 'cerulean'\ngame 'gta5'\n");
});

test('applied vehicle export can retain only the supplied native model assets', () => {
  const yft = strToU8('RSC7');
  const result = packageFiveMResourceEntries('car.yft', [['car.yft', yft]], {}, { fillMissingHighDetailModel: false });
  assert.deepEqual(result.streamAssets, ['car.yft']);
  assert.equal(result.entries['car/stream/car_hi.yft'], undefined);
  assert.equal(result.entries['car/stream/car.yft'], yft);
});

test('packageFiveMResourceEntries organizes YFT/YTD into stream/ and META + fxmanifest at resource root', () => {
  const yft = new Uint8Array([0x52, 0x53, 0x43, 0x37]);
  const hiYft = new Uint8Array([0x52, 0x53, 0x43, 0x37, 1]);
  const ytd = new Uint8Array([0x52, 0x53, 0x43, 0x37, 2]);
  const carcols = strToU8('<CVehicleModelInfoVarGlobal />');
  const carvars = strToU8('<CVehicleModelInfoVariation />');
  const report = strToU8('{"ok":true}');

  const result = packageFiveMResourceEntries(
    'patrol_hi.yft',
    [
      ['patrol.yft', yft],
      ['patrol_hi.yft', hiYft],
      ['patrol.ytd', ytd],
      ['carcols.meta', carcols],
      ['carvariations.meta', carvars],
    ],
    { 'emergency-lights-report.json': report }
  );

  assert.equal(result.resourceName, 'patrol');
  assert.equal(result.manifestPath, 'patrol/fxmanifest.lua');
  assert.deepEqual(result.streamAssets, ['patrol.yft', 'patrol_hi.yft', 'patrol.ytd']);
  assert.deepEqual(result.metaAssets, ['carcols.meta', 'carvariations.meta']);
  assert.deepEqual(result.entries['patrol/stream/patrol.yft'], yft);
  assert.deepEqual(result.entries['patrol/stream/patrol_hi.yft'], hiYft);
  assert.deepEqual(result.entries['patrol/stream/patrol.ytd'], ytd);
  assert.deepEqual(result.entries['patrol/carcols.meta'], carcols);
  assert.deepEqual(result.entries['patrol/carvariations.meta'], carvars);
  assert.deepEqual(result.entries['patrol/emergency-lights-report.json'], report);

  const manifestText = strFromU8(result.entries['patrol/fxmanifest.lua']);
  assert.match(manifestText, /data_file 'CARCOLS_FILE' 'carcols\.meta'/);
  assert.match(manifestText, /data_file 'VEHICLE_VARIATION_FILE' 'carvariations\.meta'/);
});

test('packageFiveMResourceEntries includes matching _hi.yft in stream/ when only base .yft is supplied and adds no report by default', () => {
  const yft = new Uint8Array([0x52, 0x53, 0x43, 0x37, 9]);
  const ytd = new Uint8Array([0x52, 0x53, 0x43, 0x37, 2]);
  const carcols = strToU8('<CVehicleModelInfoVarGlobal />');

  const result = packageFiveMResourceEntries('skoda.yft', [
    ['skoda.yft', yft],
    ['skoda.ytd', ytd],
    ['carcols.meta', carcols],
  ]);

  assert.deepEqual(result.streamAssets.sort(), ['skoda.yft', 'skoda.ytd', 'skoda_hi.yft']);
  assert.deepEqual(result.entries['skoda/stream/skoda.yft'], yft);
  assert.deepEqual(result.entries['skoda/stream/skoda_hi.yft'], yft);
  assert.deepEqual(result.entries['skoda/stream/skoda.ytd'], ytd);
  assert.equal(Object.keys(result.entries).some(k => /report\.json/i.test(k)), false);
});
