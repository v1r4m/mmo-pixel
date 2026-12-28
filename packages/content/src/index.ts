export const ZONE_IDS = ['neon-shallows', 'salt-highway', 'greenhouse-dome'] as const;
export type ZoneId = (typeof ZONE_IDS)[number];
