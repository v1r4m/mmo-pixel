import type { ItemId } from '@caravan/content';
import type { Exterior, FurnitureKind, Look, Paint, Turn } from '@caravan/shared';
import { PLACES, REPORT_REASONS, SHELVES } from '@caravan/shared';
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
    /** 비었으면 다음에 들어올 때 처음 칠을 준다 */
    paint: jsonb().$type<Paint | Record<string, never>>().notNull().default({}),
    exterior: jsonb().$type<Exterior | Record<string, never>>().notNull().default({}),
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

/** 가진 것. 0이 되면 줄을 지운다. 바꾸는 일은 `services/items.ts`만 한다 */
export const itemStacks = pgTable(
  'item_stacks',
  {
    ownerKind: text('owner_kind', { enum: SHELVES }).notNull(),
    /** 가방이면 사람, 창고와 나눔 상자면 차의 번호 */
    ownerId: uuid('owner_id').notNull(),
    itemId: text('item_id').$type<ItemId>().notNull(),
    qty: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerKind, t.ownerId, t.itemId] }),
    check('item_stacks_owner_kind', sql`${t.ownerKind} in ('bag', 'storage', 'box')`),
    check('item_stacks_qty', sql`${t.qty} > 0`),
  ],
);

/** 차에 놓은 가구. 줄 하나가 물건 하나다. 바꾸는 일은 `services/home.ts`만 한다 */
export const furniture = pgTable(
  'furniture',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    camperId: uuid('camper_id')
      .notNull()
      .references(() => campers.id),
    kind: text().$type<FurnitureKind>().notNull(),
    column: integer('at_column').notNull(),
    row: integer('at_row').notNull(),
    turn: integer().$type<Turn>().notNull().default(0),
  },
  (t) => [index('furniture_camper').on(t.camperId), check('furniture_turn', sql`${t.turn} between 0 and 3`)],
);

/** 장부. 더하기만 하고 고치지 않는다. 가진 것과 놓은 가구는 언제나 이것의 합과 같다 */
export const itemLedger = pgTable(
  'item_ledger',
  {
    /** 한 부탁의 번호. 다시 보내도 같다 */
    opId: uuid('op_id').notNull(),
    line: integer().notNull(),
    /** 부탁한 사람 */
    characterId: uuid('character_id')
      .notNull()
      .references(() => characters.id),
    ownerKind: text('owner_kind', { enum: PLACES }).notNull(),
    ownerId: uuid('owner_id').notNull(),
    itemId: text('item_id').$type<ItemId>().notNull(),
    delta: integer().notNull(),
    reason: text().notNull(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.opId, t.line] }),
    index('item_ledger_owner').on(t.ownerKind, t.ownerId, t.itemId),
    index('item_ledger_character').on(t.characterId, t.at),
    check('item_ledger_delta', sql`${t.delta} <> 0`),
  ],
);
