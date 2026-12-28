import type { Look } from '@caravan/shared';
import { REPORT_REASONS } from '@caravan/shared';
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * 지금 쓰는 표만 둔다. 나머지는 그 기능을 만들 때 더한다. (docs/design/03-architecture.md §6)
 * 고친 뒤에는 `pnpm db:generate`로 마이그레이션을 만든다
 */

/** 임대: 어느 방이 쓸 권한을 가졌는지. 모든 쓰기는 lease_epoch가 자기 값일 때만 된다 (§5.5) */
const lease = {
  leaseOwner: text('lease_owner'),
  leaseEpoch: integer('lease_epoch').notNull().default(0),
};

export const accounts = pgTable('accounts', {
  id: uuid().primaryKey().defaultRandom(),
  /** 토큰과 복구 코드는 해시만 저장한다 */
  tokenHash: text('token_hash').notNull().unique(),
  recoveryHash: text('recovery_hash').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  bannedAt: timestamp('banned_at', { withTimezone: true }),
});

export const characters = pgTable(
  'characters',
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .unique()
      .references(() => accounts.id),
    name: text().notNull(),
    look: jsonb().$type<Look>().notNull(),
    zoneId: text('zone_id').notNull(),
    x: real().notNull(),
    z: real().notNull(),
    status: text({ enum: ['settled', 'traveling'] })
      .notNull()
      .default('settled'),
    ...lease,
  },
  (t) => [
    // 대소문자만 다른 이름으로 남을 흉내 내지 못한다
    uniqueIndex('characters_name_unique').on(sql`lower(${t.name})`),
    check('characters_status', sql`${t.status} in ('settled', 'traveling')`),
  ],
);

export const campers = pgTable(
  'campers',
  {
    id: uuid().primaryKey().defaultRandom(),
    characterId: uuid('character_id')
      .notNull()
      .unique()
      .references(() => characters.id),
    zoneId: text('zone_id').notNull(),
    status: text({ enum: ['settled', 'traveling'] })
      .notNull()
      .default('settled'),
    paint: jsonb().notNull().default({}),
    exterior: jsonb().notNull().default({}),
    /** 혼자, 일행, 누구나 */
    access: text({ enum: ['solo', 'party', 'anyone'] })
      .notNull()
      .default('solo'),
    ...lease,
  },
  (t) => [
    check('campers_status', sql`${t.status} in ('settled', 'traveling')`),
    check('campers_access', sql`${t.access} in ('solo', 'party', 'anyone')`),
  ],
);

/** 말과 감정표현을 가린 사람. 가려진 쪽에는 알리지 않는다 */
export const blocks = pgTable(
  'blocks',
  {
    characterId: uuid('character_id')
      .notNull()
      .references(() => characters.id),
    targetId: uuid('target_id')
      .notNull()
      .references(() => characters.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.characterId, t.targetId] })],
);

export const reports = pgTable(
  'reports',
  {
    id: uuid().primaryKey().defaultRandom(),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => characters.id),
    targetId: uuid('target_id')
      .notNull()
      .references(() => characters.id),
    zoneId: text('zone_id').notNull(),
    reason: text({ enum: REPORT_REASONS }).notNull(),
    /** 신고한 사람이 들은 직전의 말들 */
    said: jsonb().$type<{ at: string; text: string }[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('reports_target').on(t.targetId, t.createdAt),
    check('reports_reason', sql`${t.reason} in ('abuse', 'spam', 'name')`),
  ],
);
