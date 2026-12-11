import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, strToU8 } from 'fflate';
import {
  buildVehicleHandlingMeta,
  buildVehiclesMeta,
  ensureCompleteFiveMMetaFiles,
  inferVehicleMetaProfile,
} from './vehicleMetaGenerator.ts';

test('inferVehicleMetaProfile classifies EU patrol sedans, SUVs, EMS vans, fire trucks, pursuit coupes, and bikes', () => {
  const sedan = inferVehicleMetaProfile({ modelName: 'octavia_pol.yft', txdName: 'octavia_pol', boneNames: ['chassis', 'door_dside_r', 'siren1'] });
  assert.equal(sedan.archetype, 'patrol_sedan');
  assert.equal(sedan.makeName, 'SKODA');
  assert.equal(sedan.handlingId, 'OCTAVIA_POL');
  assert.equal(sedan.vehicleClass, 'VC_EMERGENCY');
  assert.ok(sedan.flags.includes('FLAG_LAW_ENFORCEMENT'));

  const suv = inferVehicleMetaProfile({ modelName: 'kodiaq_pd.yft', boneNames: ['chassis', 'door_dside_r', 'siren1'] });
  assert.equal(suv.archetype, 'patrol_suv');
  assert.equal(suv.makeName, 'SKODA');
  assert.equal(suv.driveBiasFront, 0.45);

  const van = inferVehicleMetaProfile({ modelName: 'sprinter_zzs.yft', boneNames: ['chassis', 'siren1'] });
  assert.equal(van.archetype, 'ems_van');
  assert.equal(van.makeName, 'MERCEDES');
  assert.equal(van.layout, 'LAYOUT_VAN');
  assert.equal(van.audioNameHash, 'AMBULANCE');
  assert.ok(van.flags.includes('FLAG_EMERGENCY_SERVICE'));

  const fire = inferVehicleMetaProfile({ modelName: 'tatra_hasici.yft', boneNames: ['chassis', 'wheel_lm1', 'siren1'] });
  assert.equal(fire.archetype, 'fire_truck');
  assert.equal(fire.layout, 'LAYOUT_TRUCK');
  assert.equal(fire.audioNameHash, 'FIRETRUK');
  assert.ok(fire.mass >= 10000);

  const coupe = inferVehicleMetaProfile({ modelName: 'm4_pursuit.yft', boneNames: ['chassis', 'door_dside_f', 'siren1'] });
  assert.equal(coupe.archetype, 'pursuit_coupe');
  assert.equal(coupe.makeName, 'BMW');
  assert.equal(coupe.layout, 'LAYOUT_LOW');
  assert.ok(coupe.maxFlatVel >= 210);

  const bike = inferVehicleMetaProfile({ modelName: 'bmw_r1250_pol.yft', boneNames: ['chassis', 'handlebars', 'siren1'] });
  assert.equal(bike.archetype, 'patrol_bike');
  assert.equal(bike.vehicleType, 'VEHICLE_TYPE_BIKE');
  assert.equal(bike.layout, 'LAYOUT_BIKE_POLICE');

  // 3D bounding-box fallback when model name is generic
  const boundsSuv = inferVehicleMetaProfile({ modelName: 'unit01.yft', bounds: { width: 2.05, length: 4.85, height: 1.82 }, hasEmergencyLights: true });
  assert.equal(boundsSuv.archetype, 'patrol_suv');
});

test('buildVehicleHandlingMeta and buildVehiclesMeta produce matched handlingId and valid GTA V XML', () => {
  const profile = inferVehicleMetaProfile({ modelName: 'superb_pzsr.yft', txdName: 'superb_shared', boneNames: ['chassis', 'door_dside_r', 'siren1'] });
  const handling = buildVehicleHandlingMeta(profile);
  const vehicles = buildVehiclesMeta(profile);

  assert.match(handling, /<CHandlingDataMgr>/);
  assert.match(handling, /<handlingName>SUPERB_PZSR<\/handlingName>/);
  assert.match(handling, /<Item type="CCarHandlingData">/);

  assert.match(vehicles, /<CVehicleModelInfo__InitDataList>/);
  assert.match(vehicles, /<modelName>superb_pzsr<\/modelName>/);
  assert.match(vehicles, /<txdName>superb_shared<\/txdName>/);
  assert.match(vehicles, /<handlingId>SUPERB_PZSR<\/handlingId>/);
  assert.match(vehicles, /<vehicleMakeName>SKODA<\/vehicleMakeName>/);
  assert.match(vehicles, /<parent>superb_shared<\/parent>/);
  assert.match(vehicles, /<child>superb_pzsr<\/child>/);
});

test('ensureCompleteFiveMMetaFiles generates only missing META files and preserves user-supplied META untouched', () => {
  const originalCarcols = strToU8('<CVehicleModelInfoVarGlobal><!-- custom carcols --></CVehicleModelInfoVarGlobal>');
  const originalCarvars = strToU8('<CVehicleModelInfoVariation><!-- custom carvars --></CVehicleModelInfoVariation>');
  const assets = new Map<string, Uint8Array>([
    ['patrol.yft', new Uint8Array([1, 2, 3])],
    ['patrol.ytd', new Uint8Array([4, 5, 6])],
    ['carcols.meta', originalCarcols],
    ['carvariations.meta', originalCarvars],
  ]);

  const { generatedFiles } = ensureCompleteFiveMMetaFiles(assets, {
    modelName: 'patrol.yft',
    boneNames: ['chassis', 'door_dside_r', 'siren1', 'siren2'],
    hasEmergencyLights: true,
    sirenSettingId: 13,
  });

  assert.deepEqual(generatedFiles.sort(), ['handling.meta', 'vehicles.meta']);
  assert.deepEqual(assets.get('carcols.meta'), originalCarcols);
  assert.deepEqual(assets.get('carvariations.meta'), originalCarvars);
  assert.match(strFromU8(assets.get('handling.meta')!), /<handlingName>PATROL<\/handlingName>/);
  assert.match(strFromU8(assets.get('vehicles.meta')!), /<modelName>patrol<\/modelName>/);
  assert.match(strFromU8(assets.get('vehicles.meta')!), /<txdName>patrol<\/txdName>/);

  // When custom handling.meta & vehicles.meta are already present, nothing is overwritten!
  const customHandling = strToU8('<CHandlingDataMgr><!-- user handling --></CHandlingDataMgr>');
  const customVehicles = strToU8('<CVehicleModelInfo__InitDataList><!-- user vehicles --></CVehicleModelInfo__InitDataList>');
  const fullAssets = new Map<string, Uint8Array>([
    ['patrol.yft', new Uint8Array([1, 2, 3])],
    ['patrol_handling.meta', customHandling],
    ['patrol_vehicles.meta', customVehicles],
    ['carcols.meta', originalCarcols],
    ['carvariations.meta', originalCarvars],
  ]);
  const res2 = ensureCompleteFiveMMetaFiles(fullAssets, { modelName: 'patrol.yft', hasEmergencyLights: true });
  assert.deepEqual(res2.generatedFiles, []);
  assert.deepEqual(fullAssets.get('patrol_handling.meta'), customHandling);
  assert.deepEqual(fullAssets.get('patrol_vehicles.meta'), customVehicles);
  assert.equal(fullAssets.has('handling.meta'), false);
  assert.equal(fullAssets.has('vehicles.meta'), false);

  // When ALL META files are missing (only YFT + YTD), generates all 4 META files tailored to the vehicle
  const bareAssets = new Map<string, Uint8Array>([
    ['kodiaq_pol.yft', new Uint8Array([1, 2, 3])],
    ['kodiaq_pol.ytd', new Uint8Array([4, 5, 6])],
  ]);
  const res3 = ensureCompleteFiveMMetaFiles(bareAssets, {
    modelName: 'kodiaq_pol.yft',
    boneNames: ['chassis', 'siren1', 'siren2', 'siren3'],
    hasEmergencyLights: true,
    detectedSirenSlots: [1, 2, 3],
  });
  assert.deepEqual(res3.generatedFiles.sort(), ['carcols.meta', 'carvariations.meta', 'handling.meta', 'vehicles.meta']);
  assert.match(strFromU8(bareAssets.get('carcols.meta')!), /kodiaq_pol_nonels/);
  assert.match(strFromU8(bareAssets.get('carvariations.meta')!), /<modelName>kodiaq_pol<\/modelName>/);
});
