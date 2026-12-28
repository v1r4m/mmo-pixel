import type { ReportReason } from '@caravan/shared';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { blocks, reports } from '../db/schema.ts';

export interface Report {
  readonly reporterId: string;
  readonly targetId: string;
  readonly zoneId: string;
  readonly reason: ReportReason;
  /** 신고한 사람이 들은 그 사람의 직전 말들. 별표로 가리기 전의 글 */
  readonly said: readonly { readonly at: string; readonly text: string }[];
}

/** 이 사람이 말을 가린 사람들 */
export async function blockedBy(db: Db, characterId: string): Promise<string[]> {
  const rows = await db
    .select({ id: blocks.targetId })
    .from(blocks)
    .where(eq(blocks.characterId, characterId));
  return rows.map(({ id }) => id);
}

export async function setBlocked(db: Db, characterId: string, targetId: string, on: boolean): Promise<void> {
  if (on) await db.insert(blocks).values({ characterId, targetId }).onConflictDoNothing();
  else await db.delete(blocks).where(and(eq(blocks.characterId, characterId), eq(blocks.targetId, targetId)));
}

export async function fileReport(db: Db, report: Report): Promise<void> {
  await db.insert(reports).values({ ...report, said: [...report.said] });
}
