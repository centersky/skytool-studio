import { strToU8 } from 'fflate';
import {
  buildNonElsCarcolsMeta,
  defaultSequencerForSiren,
  escapeXmlText,
  patchCarvariationsMeta,
} from './elsToNonEls.ts';
import { deriveFiveMResourceName, resolveFiveMDataFileType } from './fivemResourcePack.ts';

export type VehicleMetaArchetype =
  | 'patrol_sedan'
  | 'patrol_suv'
  | 'pursuit_coupe'
  | 'ems_van'
  | 'fire_truck'
  | 'patrol_bike';

export interface VehicleBoundsMeters {
  width: number;
  length: number;
  height: number;
}

export interface VehicleMetaInferenceInput {
  modelName: string;
  txdName?: string;
  boneNames?: string[];
  bounds?: VehicleBoundsMeters | null;
  hasEmergencyLights?: boolean;
  sirenSettingId?: number;
  detectedSirenSlots?: number[];
}

export interface VehicleMetaProfile {
  archetype: VehicleMetaArchetype;
  modelName: string;
  txdName: string;
  handlingId: string;
  gameName: string;
  makeName: string;
  vehicleClass: string;
  vehicleType: 'VEHICLE_TYPE_CAR' | 'VEHICLE_TYPE_BIKE';
  layout: string;
  audioNameHash: string;
  flags: string[];
  mass: number;
  initialDragCoeff: number;
  centreOfMassZ: number;
  driveBiasFront: number;
  driveGears: number;
  driveForce: number;
  driveInertia: number;
  clutchUpShift: number;
  clutchDownShift: number;
  maxFlatVel: number;
  brakeForce: number;
  brakeBiasFront: number;
  handBrakeForce: number;
  steeringLock: number;
  tractionCurveMax: number;
  tractionCurveMin: number;
  tractionCurveLateral: number;
  suspensionForce: number;
  suspensionCompDamp: number;
  suspensionReboundDamp: number;
  suspensionUpperLimit: number;
  suspensionLowerLimit: number;
  suspensionRaise: number;
  suspensionBiasFront: number;
  antiRollBarForce: number;
  antiRollBarBiasFront: number;
  rollCentreHeightFront: number;
  rollCentreHeightRear: number;
  monetaryValue: number;
  aiHandling: string;
  strModelFlags: string;
  strHandlingFlags: string;
}

const MAKE_PATTERNS: Array<{ pattern: RegExp; make: string }> = [
  { pattern: /(?:skoda|octavia|superb|kodiaq|karoq|scala|fabia|kamiq)/i, make: 'SKODA' },
  { pattern: /(?:vw|volkswagen|passat|golf|touareg|tiguan|arteon|transporter|multivan|crafter|amarok|caddy)/i, make: 'VW' },
  { pattern: /(?:bmw|m3|m4|m5|m8|x3|x5|x6|330|530|540|r1200|r1250)/i, make: 'BMW' },
  { pattern: /(?:audi|a4|a6|a8|q5|q7|q8|rs4|rs6|rs7|s4|s6|r8)/i, make: 'AUDI' },
  { pattern: /(?:merc|benz|amg|sprinter|vito|e63|c63|g63|g500|gle|gls|cla|w213|w205)/i, make: 'MERCEDES' },
  { pattern: /(?:ford|explorer|fpiu|fpib|taurus|mustang|transit|ranger|f150|f250|cvpi|crownvic)/i, make: 'FORD' },
  { pattern: /(?:dodge|charger|durango|challenger|ram)/i, make: 'DODGE' },
  { pattern: /(?:chevy|chevrolet|tahoe|suburban|camaro|corvette|caprice|impala|silverado)/i, make: 'CHEVY' },
  { pattern: /(?:volvo|v60|v90|xc60|xc90)/i, make: 'VOLVO' },
  { pattern: /(?:porsche|911|cayenne|macan|panamera)/i, make: 'PORSCHE' },
  { pattern: /(?:toyota|hilux|landcruiser|rav4|camry|corolla)/i, make: 'TOYOTA' },
  { pattern: /(?:hyundai|tucson|i30|i40|santafe)/i, make: 'HYUNDAI' },
  { pattern: /(?:kia|ceed|sportage|stinger|sorento)/i, make: 'KIA' },
  { pattern: /(?:opel|insignia|astra|vivaro|movano)/i, make: 'OPEL' },
  { pattern: /(?:peugeot|308|508|3008|boxer|expert)/i, make: 'PEUGEOT' },
  { pattern: /(?:renault|megane|trafic|master|talisman)/i, make: 'RENAULT' },
  { pattern: /(?:seat|cupra|leon|ateca|formentor)/i, make: 'SEAT' },
  { pattern: /(?:iveco|daily)/i, make: 'IVECO' },
  { pattern: /(?:scania)/i, make: 'SCANIA' },
  { pattern: /(?:tatra)/i, make: 'TATRA' },
  { pattern: /(?:^|[_-])man(?:[_-]|$)|tgs|tgm|tge/i, make: 'MAN' },
];

function inferMakeName(modelName: string): string {
  for (const entry of MAKE_PATTERNS) {
    if (entry.pattern.test(modelName)) return entry.make;
  }
  return '';
}

function buildHandlingId(modelName: string): string {
  const cleaned = modelName
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'SKYTOOL').slice(0, 14);
}

function buildGameName(modelName: string): string {
  const cleaned = modelName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return (cleaned || 'SKYTOOL').slice(0, 11);
}

function isSirenOrEmergencyBone(name: string): boolean {
  return /^(?:siren\d+|lightbar|extra_\d+)$/i.test(name);
}

export function inferVehicleMetaProfile(input: VehicleMetaInferenceInput): VehicleMetaProfile {
  const modelName = deriveFiveMResourceName(input.modelName);
  const txdName = input.txdName ? deriveFiveMResourceName(input.txdName.replace(/\.ytd$/i, '')) : modelName;
  const bones = (input.boneNames || []).map(b => b.toLowerCase());
  const boneSet = new Set(bones);
  const bounds = input.bounds && Number.isFinite(input.bounds.width) && Number.isFinite(input.bounds.length) && Number.isFinite(input.bounds.height)
    ? input.bounds
    : null;

  const hasRearDoors = boneSet.has('door_dside_r') || boneSet.has('door_pside_r');
  const hasSixWheels = boneSet.has('wheel_lm1') || boneSet.has('wheel_rm1') || boneSet.has('wheel_lm2') || boneSet.has('wheel_rm2');
  const hasBikeBones = boneSet.has('handlebars') || boneSet.has('forks_u') || boneSet.has('forks_l');
  const emergencyByName = /(?:pol|police|pd|sheriff|patrol|ems|amb|zzs|hasici|fire|rescue|sanitka|zachranka|hazz|mup|pcr|pzsr|swat|fbi|riot|interceptor|pursuit)/i.test(modelName);
  const isEmergency = input.hasEmergencyLights ?? (emergencyByName || bones.some(isSirenOrEmergencyBone));
  const isFireName = /(?:fire|hasici|hazz|feuerwehr|ladder|engine|pumper|tatra|scania|cas\d*|truck)/i.test(modelName);
  const isEmsVanName = /(?:ems|amb|zzs|zachranka|sanitka|medic|sprinter|crafter|ducato|boxer|transit|transporter|multivan|vito|vivaro|trafic|master|van|rescue)/i.test(modelName);
  const isBikeName = /(?:moto|bike|policeb|r1200|r1250|harley|kawasaki|yamaha|ducati)/i.test(modelName);
  const isSuvName = /(?:suv|kodiaq|karoq|touareg|tiguan|tahoe|suburban|explorer|fpiu|durango|x3|x5|x6|q5|q7|q8|gle|gls|g63|g500|landcruiser|hilux|ranger|amarok|f150|f250|ram|pickup|xc60|xc90|cayenne|tucson|sportage|4x4)/i.test(modelName);
  const isPursuitName = /(?:amg|m3|m4|m5|m8|rs4|rs6|rs7|r8|porsche|911|gtr|corvette|mustang|camaro|challenger|hellcat|ferrari|lambo|interceptor|pursuit|sport|gt\d*|e63|c63)/i.test(modelName);

  let archetype: VehicleMetaArchetype = 'patrol_sedan';
  if (isBikeName || hasBikeBones || (bounds && bounds.width > 0.3 && bounds.width <= 1.15 && bounds.length <= 2.9)) {
    archetype = 'patrol_bike';
  } else if (isFireName || hasSixWheels || (bounds && bounds.length >= 6.4 && bounds.height >= 2.35)) {
    archetype = 'fire_truck';
  } else if (isEmsVanName || (bounds && bounds.height >= 2.15 && bounds.length >= 4.7)) {
    archetype = 'ems_van';
  } else if (isSuvName || (bounds && bounds.height >= 1.68 && bounds.width >= 1.85)) {
    archetype = 'patrol_suv';
  } else if (isPursuitName || (bounds && bounds.height > 0.8 && bounds.height <= 1.38 && !hasRearDoors)) {
    archetype = 'pursuit_coupe';
  }

  const handlingId = buildHandlingId(modelName);
  const gameName = buildGameName(modelName);
  const makeName = inferMakeName(modelName);

  const baseEmergencyFlags = isEmergency
    ? [
        ...(archetype === 'ems_van' || archetype === 'fire_truck' ? [] : ['FLAG_LAW_ENFORCEMENT']),
        'FLAG_EMERGENCY_SERVICE',
        'FLAG_HAS_LIVERY',
        'FLAG_NO_RESPRAY',
        'FLAG_DONT_SPAWN_IN_CARGEN',
      ]
    : ['FLAG_HAS_LIVERY'];

  const clampComZ = (fallback: number) => {
    if (!bounds || bounds.height <= 0.6) return fallback;
    return Number(Math.max(-0.25, Math.min(0.45, fallback)).toFixed(4));
  };

  if (archetype === 'fire_truck') {
    return {
      archetype,
      modelName,
      txdName,
      handlingId,
      gameName,
      makeName,
      vehicleClass: isEmergency ? 'VC_EMERGENCY' : 'VC_COMMERCIAL',
      vehicleType: 'VEHICLE_TYPE_CAR',
      layout: 'LAYOUT_TRUCK',
      audioNameHash: isEmergency ? 'FIRETRUK' : 'PHANTOM',
      flags: [...new Set(['FLAG_BIG', 'FLAG_AVOID_TURNS', ...baseEmergencyFlags])],
      mass: 11500,
      initialDragCoeff: 12.5,
      centreOfMassZ: clampComZ(0.25),
      driveBiasFront: 0.25,
      driveGears: 6,
      driveForce: 0.24,
      driveInertia: 0.9,
      clutchUpShift: 1.5,
      clutchDownShift: 1.5,
      maxFlatVel: 132,
      brakeForce: 0.45,
      brakeBiasFront: 0.52,
      handBrakeForce: 0.4,
      steeringLock: 36,
      tractionCurveMax: 1.85,
      tractionCurveMin: 1.62,
      tractionCurveLateral: 22.5,
      suspensionForce: 1.85,
      suspensionCompDamp: 1.25,
      suspensionReboundDamp: 1.8,
      suspensionUpperLimit: 0.14,
      suspensionLowerLimit: -0.16,
      suspensionRaise: 0.0,
      suspensionBiasFront: 0.5,
      antiRollBarForce: 0.75,
      antiRollBarBiasFront: 0.55,
      rollCentreHeightFront: 0.45,
      rollCentreHeightRear: 0.45,
      monetaryValue: 250000,
      aiHandling: 'TRUCK',
      strModelFlags: '440010',
      strHandlingFlags: '0',
    };
  }

  if (archetype === 'ems_van') {
    return {
      archetype,
      modelName,
      txdName,
      handlingId,
      gameName,
      makeName,
      vehicleClass: isEmergency ? 'VC_EMERGENCY' : 'VC_VANS',
      vehicleType: 'VEHICLE_TYPE_CAR',
      layout: 'LAYOUT_VAN',
      audioNameHash: isEmergency ? 'AMBULANCE' : 'SPEEDO',
      flags: [...new Set([...baseEmergencyFlags])],
      mass: 2950,
      initialDragCoeff: 9.2,
      centreOfMassZ: clampComZ(0.08),
      driveBiasFront: 0.4,
      driveGears: 6,
      driveForce: 0.28,
      driveInertia: 1.0,
      clutchUpShift: 1.9,
      clutchDownShift: 1.9,
      maxFlatVel: 158,
      brakeForce: 0.72,
      brakeBiasFront: 0.55,
      handBrakeForce: 0.55,
      steeringLock: 38,
      tractionCurveMax: 2.1,
      tractionCurveMin: 1.88,
      tractionCurveLateral: 22.5,
      suspensionForce: 2.25,
      suspensionCompDamp: 1.3,
      suspensionReboundDamp: 1.95,
      suspensionUpperLimit: 0.12,
      suspensionLowerLimit: -0.14,
      suspensionRaise: 0.0,
      suspensionBiasFront: 0.5,
      antiRollBarForce: 0.85,
      antiRollBarBiasFront: 0.55,
      rollCentreHeightFront: 0.36,
      rollCentreHeightRear: 0.36,
      monetaryValue: 95000,
      aiHandling: 'AVERAGE',
      strModelFlags: '440010',
      strHandlingFlags: '0',
    };
  }

  if (archetype === 'patrol_bike') {
    return {
      archetype,
      modelName,
      txdName,
      handlingId,
      gameName,
      makeName,
      vehicleClass: isEmergency ? 'VC_EMERGENCY' : 'VC_MOTORCYCLES',
      vehicleType: 'VEHICLE_TYPE_BIKE',
      layout: isEmergency ? 'LAYOUT_BIKE_POLICE' : 'LAYOUT_BIKE_SPORT',
      audioNameHash: isEmergency ? 'POLICEB' : 'BATI',
      flags: [...new Set([...baseEmergencyFlags])],
      mass: 310,
      initialDragCoeff: 6.5,
      centreOfMassZ: clampComZ(-0.12),
      driveBiasFront: 0.0,
      driveGears: 6,
      driveForce: 0.36,
      driveInertia: 1.15,
      clutchUpShift: 3.0,
      clutchDownShift: 3.0,
      maxFlatVel: 185,
      brakeForce: 1.1,
      brakeBiasFront: 0.65,
      handBrakeForce: 0.65,
      steeringLock: 36,
      tractionCurveMax: 2.35,
      tractionCurveMin: 2.05,
      tractionCurveLateral: 24.0,
      suspensionForce: 3.2,
      suspensionCompDamp: 1.6,
      suspensionReboundDamp: 2.3,
      suspensionUpperLimit: 0.1,
      suspensionLowerLimit: -0.1,
      suspensionRaise: 0.0,
      suspensionBiasFront: 0.52,
      antiRollBarForce: 0.0,
      antiRollBarBiasFront: 0.5,
      rollCentreHeightFront: 0.2,
      rollCentreHeightRear: 0.2,
      monetaryValue: 35000,
      aiHandling: 'SPORTS_CAR',
      strModelFlags: '440010',
      strHandlingFlags: '0',
    };
  }

  if (archetype === 'patrol_suv') {
    return {
      archetype,
      modelName,
      txdName,
      handlingId,
      gameName,
      makeName,
      vehicleClass: isEmergency ? 'VC_EMERGENCY' : 'VC_SUVS',
      vehicleType: 'VEHICLE_TYPE_CAR',
      layout: 'LAYOUT_STANDARD',
      audioNameHash: isEmergency ? 'POLICE3' : 'BALLER',
      flags: [...new Set([...baseEmergencyFlags])],
      mass: 2250,
      initialDragCoeff: 7.4,
      centreOfMassZ: clampComZ(-0.02),
      driveBiasFront: 0.45,
      driveGears: 6,
      driveForce: 0.31,
      driveInertia: 1.0,
      clutchUpShift: 2.2,
      clutchDownShift: 2.2,
      maxFlatVel: 182,
      brakeForce: 0.92,
      brakeBiasFront: 0.55,
      handBrakeForce: 0.65,
      steeringLock: 39,
      tractionCurveMax: 2.32,
      tractionCurveMin: 2.08,
      tractionCurveLateral: 22.5,
      suspensionForce: 2.35,
      suspensionCompDamp: 1.35,
      suspensionReboundDamp: 2.05,
      suspensionUpperLimit: 0.12,
      suspensionLowerLimit: -0.14,
      suspensionRaise: 0.0,
      suspensionBiasFront: 0.5,
      antiRollBarForce: 0.9,
      antiRollBarBiasFront: 0.55,
      rollCentreHeightFront: 0.34,
      rollCentreHeightRear: 0.34,
      monetaryValue: 75000,
      aiHandling: 'AVERAGE',
      strModelFlags: '440010',
      strHandlingFlags: '0',
    };
  }

  if (archetype === 'pursuit_coupe') {
    return {
      archetype,
      modelName,
      txdName,
      handlingId,
      gameName,
      makeName,
      vehicleClass: isEmergency ? 'VC_EMERGENCY' : 'VC_SPORTS',
      vehicleType: 'VEHICLE_TYPE_CAR',
      layout: hasRearDoors ? 'LAYOUT_STANDARD' : 'LAYOUT_LOW',
      audioNameHash: isEmergency ? 'POLICE3' : 'BUFFALO',
      flags: [...new Set(['FLAG_SPORTS', ...baseEmergencyFlags])],
      mass: 1680,
      initialDragCoeff: 5.8,
      centreOfMassZ: clampComZ(-0.14),
      driveBiasFront: 0.35,
      driveGears: 7,
      driveForce: 0.37,
      driveInertia: 1.05,
      clutchUpShift: 2.8,
      clutchDownShift: 2.7,
      maxFlatVel: 220,
      brakeForce: 1.15,
      brakeBiasFront: 0.56,
      handBrakeForce: 0.72,
      steeringLock: 40,
      tractionCurveMax: 2.65,
      tractionCurveMin: 2.38,
      tractionCurveLateral: 22.5,
      suspensionForce: 2.65,
      suspensionCompDamp: 1.45,
      suspensionReboundDamp: 2.25,
      suspensionUpperLimit: 0.09,
      suspensionLowerLimit: -0.11,
      suspensionRaise: 0.0,
      suspensionBiasFront: 0.5,
      antiRollBarForce: 1.0,
      antiRollBarBiasFront: 0.55,
      rollCentreHeightFront: 0.24,
      rollCentreHeightRear: 0.24,
      monetaryValue: 115000,
      aiHandling: 'SPORTS_CAR',
      strModelFlags: '440010',
      strHandlingFlags: '0',
    };
  }

  // Default: patrol_sedan
  return {
    archetype: 'patrol_sedan',
    modelName,
    txdName,
    handlingId,
    gameName,
    makeName,
    vehicleClass: isEmergency ? 'VC_EMERGENCY' : 'VC_SEDANS',
    vehicleType: 'VEHICLE_TYPE_CAR',
    layout: 'LAYOUT_STANDARD',
    audioNameHash: isEmergency ? 'POLICE2' : 'TAILGATER',
    flags: [...new Set([...baseEmergencyFlags])],
    mass: 1780,
    initialDragCoeff: 6.4,
    centreOfMassZ: clampComZ(-0.1),
    driveBiasFront: 0.4,
    driveGears: 6,
    driveForce: 0.33,
    driveInertia: 1.0,
    clutchUpShift: 2.4,
    clutchDownShift: 2.3,
    maxFlatVel: 196,
    brakeForce: 1.02,
    brakeBiasFront: 0.55,
    handBrakeForce: 0.68,
    steeringLock: 40,
    tractionCurveMax: 2.48,
    tractionCurveMin: 2.22,
    tractionCurveLateral: 22.5,
    suspensionForce: 2.45,
    suspensionCompDamp: 1.4,
    suspensionReboundDamp: 2.15,
    suspensionUpperLimit: 0.1,
    suspensionLowerLimit: -0.12,
    suspensionRaise: 0.0,
    suspensionBiasFront: 0.5,
    antiRollBarForce: 0.92,
    antiRollBarBiasFront: 0.55,
    rollCentreHeightFront: 0.28,
    rollCentreHeightRear: 0.28,
    monetaryValue: 65000,
    aiHandling: 'SPORTS_CAR',
    strModelFlags: '440010',
    strHandlingFlags: '0',
  };
}

export function buildVehicleHandlingMeta(profile: VehicleMetaProfile): string {
  const f = (value: number) => value.toFixed(6);
  return `<?xml version="1.0" encoding="UTF-8"?>
<CHandlingDataMgr>
  <HandlingData>
    <Item type="CHandlingData">
      <handlingName>${escapeXmlText(profile.handlingId)}</handlingName>
      <fMass value="${f(profile.mass)}" />
      <fInitialDragCoeff value="${f(profile.initialDragCoeff)}" />
      <fPercentSubmerged value="85.000000" />
      <vecCentreOfMassOffset x="0.000000" y="0.000000" z="${f(profile.centreOfMassZ)}" />
      <vecInertiaMultiplier x="1.000000" y="1.000000" z="1.000000" />
      <fDriveBiasFront value="${f(profile.driveBiasFront)}" />
      <nInitialDriveGears value="${profile.driveGears}" />
      <fInitialDriveForce value="${f(profile.driveForce)}" />
      <fDriveInertia value="${f(profile.driveInertia)}" />
      <fClutchChangeRateScaleUpShift value="${f(profile.clutchUpShift)}" />
      <fClutchChangeRateScaleDownShift value="${f(profile.clutchDownShift)}" />
      <fInitialDriveMaxFlatVel value="${f(profile.maxFlatVel)}" />
      <fBrakeForce value="${f(profile.brakeForce)}" />
      <fBrakeBiasFront value="${f(profile.brakeBiasFront)}" />
      <fHandBrakeForce value="${f(profile.handBrakeForce)}" />
      <fSteeringLock value="${f(profile.steeringLock)}" />
      <fTractionCurveMax value="${f(profile.tractionCurveMax)}" />
      <fTractionCurveMin value="${f(profile.tractionCurveMin)}" />
      <fTractionCurveLateral value="${f(profile.tractionCurveLateral)}" />
      <fTractionSpringDeltaMax value="0.150000" />
      <fLowSpeedTractionLossMult value="0.450000" />
      <fCamberStiffnesss value="0.000000" />
      <fTractionBiasFront value="0.490000" />
      <fTractionLossMult value="1.000000" />
      <fSuspensionForce value="${f(profile.suspensionForce)}" />
      <fSuspensionCompDamp value="${f(profile.suspensionCompDamp)}" />
      <fSuspensionReboundDamp value="${f(profile.suspensionReboundDamp)}" />
      <fSuspensionUpperLimit value="${f(profile.suspensionUpperLimit)}" />
      <fSuspensionLowerLimit value="${f(profile.suspensionLowerLimit)}" />
      <fSuspensionRaise value="${f(profile.suspensionRaise)}" />
      <fSuspensionBiasFront value="${f(profile.suspensionBiasFront)}" />
      <fAntiRollBarForce value="${f(profile.antiRollBarForce)}" />
      <fAntiRollBarBiasFront value="${f(profile.antiRollBarBiasFront)}" />
      <fRollCentreHeightFront value="${f(profile.rollCentreHeightFront)}" />
      <fRollCentreHeightRear value="${f(profile.rollCentreHeightRear)}" />
      <fCollisionDamageMult value="0.700000" />
      <fWeaponDamageMult value="0.750000" />
      <fDeformationDamageMult value="0.700000" />
      <fEngineDamageMult value="1.200000" />
      <fPetrolTankVolume value="65.000000" />
      <fOilVolume value="5.500000" />
      <fSeatOffsetDistX value="0.000000" />
      <fSeatOffsetDistY value="0.000000" />
      <fSeatOffsetDistZ value="0.000000" />
      <nMonetaryValue value="${profile.monetaryValue}" />
      <strModelFlags>${profile.strModelFlags}</strModelFlags>
      <strHandlingFlags>${profile.strHandlingFlags}</strHandlingFlags>
      <strDamageFlags>0</strDamageFlags>
      <AIHandling>${profile.aiHandling}</AIHandling>
      <SubHandlingData>
        <Item type="CCarHandlingData">
          <fBackEndPopUpCarImpulseMult value="0.080000" />
          <fBackEndPopUpBuildingImpulseMult value="0.030000" />
          <fBackEndPopUpMaxDeltaSpeed value="0.600000" />
        </Item>
        <Item type="NULL" />
        <Item type="NULL" />
      </SubHandlingData>
    </Item>
  </HandlingData>
</CHandlingDataMgr>
`;
}

export function buildVehiclesMeta(profile: VehicleMetaProfile): string {
  const txdRelationshipXml = profile.txdName !== profile.modelName
    ? `  <txdRelationships>
    <Item>
      <parent>${escapeXmlText(profile.txdName)}</parent>
      <child>${escapeXmlText(profile.modelName)}</child>
    </Item>
  </txdRelationships>`
    : '  <txdRelationships />';

  return `<?xml version="1.0" encoding="UTF-8"?>
<CVehicleModelInfo__InitDataList>
  <residentTxd>vehshare</residentTxd>
  <residentAnims />
  <InitDatas>
    <Item>
      <modelName>${escapeXmlText(profile.modelName)}</modelName>
      <txdName>${escapeXmlText(profile.txdName)}</txdName>
      <handlingId>${escapeXmlText(profile.handlingId)}</handlingId>
      <gameName>${escapeXmlText(profile.gameName)}</gameName>
      <vehicleMakeName>${escapeXmlText(profile.makeName)}</vehicleMakeName>
      <expressionDictName>null</expressionDictName>
      <expressionName>null</expressionName>
      <animConvRoofDictName>null</animConvRoofDictName>
      <animConvRoofName>null</animConvRoofName>
      <animConvRoofWindowsAffected />
      <ptfxAssetName>null</ptfxAssetName>
      <audioNameHash>${escapeXmlText(profile.audioNameHash)}</audioNameHash>
      <layout>${escapeXmlText(profile.layout)}</layout>
      <coverBoundOffsets>POLICE_COVER_OFFSET_INFO</coverBoundOffsets>
      <explosionInfo>EXPLOSION_INFO_DEFAULT</explosionInfo>
      <scenarioLayout />
      <cameraName>DEFAULT_FOLLOW_VEHICLE_CAMERA</cameraName>
      <aimCameraName>DEFAULT_THIRD_PERSON_VEHICLE_AIM_CAMERA</aimCameraName>
      <bonnetCameraName>VEHICLE_BONNET_CAMERA_STANDARD</bonnetCameraName>
      <povCameraName>DEFAULT_POV_CAMERA</povCameraName>
      <FirstPersonDriveByIKOffset x="0.000000" y="0.000000" z="0.000000" />
      <FirstPersonDriveByUnarmedIKOffset x="0.000000" y="0.000000" z="0.000000" />
      <FirstPersonProjectileDriveByIKOffset x="0.000000" y="0.000000" z="0.000000" />
      <FirstPersonProjectileDriveByPassengerIKOffset x="0.000000" y="0.000000" z="0.000000" />
      <FirstPersonDriveByRightPassengerIKOffset x="0.000000" y="0.000000" z="0.000000" />
      <FirstPersonDriveByLeftPassengerIKOffset x="0.000000" y="0.000000" z="0.000000" />
      <FirstPersonMobilePhoneOffset x="0.146000" y="0.289000" z="0.514000" />
      <FirstPersonPassengerMobilePhoneOffset x="0.136000" y="0.223000" z="0.425000" />
      <PovCameraOffset x="0.000000" y="-0.180000" z="0.650000" />
      <PovCameraVerticalAdjustmentForRollCage value="0.000000" />
      <PovPassengerCameraOffset x="0.000000" y="0.000000" z="0.000000" />
      <PovRearPassengerCameraOffset x="0.000000" y="0.000000" z="0.000000" />
      <vfxInfoName>VFXVEHICLEINFO_CAR_GENERIC</vfxInfoName>
      <shouldUseCinematicViewMode value="true" />
      <shouldCameraTransitionOnClimbUpDown value="false" />
      <shouldCameraIgnoreExiting value="false" />
      <AllowPretendOccupants value="true" />
      <AllowJoyriding value="false" />
      <AllowSundayDriving value="false" />
      <AllowBodyColorMapping value="true" />
      <wheelScale value="0.260000" />
      <wheelScaleRear value="0.260000" />
      <dirtLevelMin value="0.000000" />
      <dirtLevelMax value="0.450000" />
      <envEffScaleMin value="0.000000" />
      <envEffScaleMax value="1.000000" />
      <envEffScaleMin2 value="0.000000" />
      <envEffScaleMax2 value="1.000000" />
      <damageMapScale value="0.600000" />
      <damageOffsetScale value="1.000000" />
      <diffuseTint value="0x00FFFFFF" />
      <steerWheelMult value="1.000000" />
      <HDTextureDist value="5.000000" />
      <lodDistances content="float_array">
        15.000000
        30.000000
        60.000000
        120.000000
        500.000000
        500.000000
      </lodDistances>
      <minSeatHeight value="0.850000" />
      <identicalModelSpawnDistance value="20" />
      <maxNumOfSameColor value="10" />
      <defaultBodyHealth value="1000.000000" />
      <pretendOccupantsScale value="1.000000" />
      <visibleSpawnDistScale value="1.000000" />
      <trackerPathWidth value="2.000000" />
      <weaponForceMult value="1.000000" />
      <frequency value="100" />
      <swankness>SWANKNESS_3</swankness>
      <maxNum value="10" />
      <flags>${profile.flags.join(' ')}</flags>
      <type>${profile.vehicleType}</type>
      <plateType>VPT_FRONT_AND_BACK_PLATES</plateType>
      <dashboardType>VDT_RACE</dashboardType>
      <vehicleClass>${profile.vehicleClass}</vehicleClass>
      <wheelType>VWT_SPORT</wheelType>
      <trailers />
      <additionalTrailers />
      <drivers />
      <extraIncludes />
      <doorsWithCollisionWhenClosed />
      <driveableDoors />
      <bumpersNeedToCollideWithMap value="false" />
      <needsRopeTexture value="false" />
      <requiredExtras />
      <rewards />
      <cinematicPartCamera>
        <Item>WHEEL_FRONT_RIGHT_CAMERA</Item>
        <Item>WHEEL_FRONT_LEFT_CAMERA</Item>
        <Item>WHEEL_REAR_RIGHT_CAMERA</Item>
        <Item>WHEEL_REAR_LEFT_CAMERA</Item>
      </cinematicPartCamera>
      <NmBraceOverrideSet />
      <buoyancySphereOffset x="0.000000" y="0.000000" z="0.000000" />
      <buoyancySphereSizeScale value="1.000000" />
      <pOverrideRagdollThreshold type="NULL" />
      <firstPersonDrivebyData>
        <Item>STD_POLICE_FRONT_LEFT</Item>
        <Item>STD_POLICE_FRONT_RIGHT</Item>
        <Item>STD_POLICE_REAR_LEFT</Item>
        <Item>STD_POLICE_REAR_RIGHT</Item>
      </firstPersonDrivebyData>
    </Item>
  </InitDatas>
${txdRelationshipXml}
</CVehicleModelInfo__InitDataList>
`;
}

/**
 * Generates any missing FiveM META files (handling.meta, vehicles.meta, and when absent
 * carvariations.meta / carcols.meta) tailored to the imported vehicle without overwriting
 * any META files already supplied by the user.
 */
export function ensureCompleteFiveMMetaFiles(
  assets: Map<string, Uint8Array>,
  input: VehicleMetaInferenceInput
): { profile: VehicleMetaProfile; generatedFiles: string[] } {
  const existingTypes = new Set<string>();
  const ytdNames: string[] = [];
  for (const name of assets.keys()) {
    const type = resolveFiveMDataFileType(name);
    if (type) existingTypes.add(type);
    if (/\.ytd$/i.test(name)) ytdNames.push(name);
  }

  const normalizedModel = deriveFiveMResourceName(input.modelName);
  const matchingYtd = ytdNames.find(n => deriveFiveMResourceName(n.replace(/\.ytd$/i, '')) === normalizedModel) || ytdNames[0];
  const txdName = input.txdName || (matchingYtd ? matchingYtd.replace(/^.*[\\/]/, '').replace(/\.ytd$/i, '') : normalizedModel);

  const profile = inferVehicleMetaProfile({ ...input, txdName });
  const generatedFiles: string[] = [];

  if (!existingTypes.has('HANDLING_FILE')) {
    assets.set('handling.meta', strToU8(buildVehicleHandlingMeta(profile)));
    generatedFiles.push('handling.meta');
  }

  if (!existingTypes.has('VEHICLE_METADATA_FILE')) {
    assets.set('vehicles.meta', strToU8(buildVehiclesMeta(profile)));
    generatedFiles.push('vehicles.meta');
  }

  const sirenSettingId = input.sirenSettingId && input.sirenSettingId > 0 ? input.sirenSettingId : 13;
  const hasEmergency = input.hasEmergencyLights ?? profile.vehicleClass === 'VC_EMERGENCY';

  if (!existingTypes.has('VEHICLE_VARIATION_FILE')) {
    assets.set('carvariations.meta', strToU8(patchCarvariationsMeta(null, profile.modelName, hasEmergency ? sirenSettingId : 0)));
    generatedFiles.push('carvariations.meta');
  }

  if (hasEmergency && !existingTypes.has('CARCOLS_FILE')) {
    const slots = (input.detectedSirenSlots && input.detectedSirenSlots.length > 0
      ? [...new Set(input.detectedSirenSlots)].filter(n => n >= 1 && n <= 20).sort((a, b) => a - b)
      : [1, 2, 3, 4]);
    const carcols = buildNonElsCarcolsMeta(null, {
      sirenSettingId,
      name: `${profile.modelName}_nonels`,
      bpm: 540,
      scaleFactor: 100,
      sirens: slots.map((slot, idx) => ({
        sourceBone: `siren${slot}`,
        targetSiren: slot,
        color: idx % 2 === 0 ? '#0055FF' : '#FF1A1A',
        sequencer: defaultSequencerForSiren(slot),
        intensity: 2.5,
      })),
    });
    assets.set('carcols.meta', strToU8(carcols));
    generatedFiles.push('carcols.meta');
  }

  return { profile, generatedFiles };
}
