/** Only server-verifiable work can have a credit price. Browser editing stays free. */
export const STUDIO_FEATURES = {
  'ai.livery': 'AI livery generation',
  'ai.reference': 'Reference analysis',
  'ai.edit': 'AI edit command',
  'vehicle.export': 'Ready-to-Paint export',
  'uv.inspect': 'Native UV inspection',
  'uv.apply': 'Native UV save',
  'emergency.inspect': 'Emergency Lights inspection',
  'emergency.export': 'Emergency Lights export',
  'photo.render': 'Ultra Realistic 4K render',
} as const;
export type StudioFeature = keyof typeof STUDIO_FEATURES;
export const CREDIT_LIMIT = 1_000_000_000;
