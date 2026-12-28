import { createHash, randomBytes } from 'node:crypto';

/** 헷갈리는 I, L, O, U를 뺀 32자. 손으로 옮겨 적는다 */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE = { groups: 4, size: 5 };
const CODE_LENGTH = CODE.groups * CODE.size;

/** 256비트. 브라우저가 보관한다 */
export const newToken = (): string => randomBytes(32).toString('base64url');

/** 100비트. 맞혀 볼 수 없는 길이라 느린 해시가 필요 없다 */
export function newRecoveryCode(): string {
  const letters = Array.from(randomBytes(CODE_LENGTH), (byte) => LETTERS[byte & 31]).join('');
  return Array.from({ length: CODE.groups }, (_, i) =>
    letters.slice(i * CODE.size, (i + 1) * CODE.size),
  ).join('-');
}

/** 사람이 적은 코드를 저장할 때의 꼴로. 소문자, 빈칸, 줄표, 닮은 글자를 받아 준다. 코드일 수 없으면 null */
export function tidyRecoveryCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : null;
}

export const hashSecret = (secret: string): string => createHash('sha256').update(secret).digest('hex');
