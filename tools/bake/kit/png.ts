import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export interface Image {
  readonly w: number;
  readonly h: number;
  /** RGBA, 8비트 */
  readonly data: Uint8Array;
}

function chunk(type: string, body: Buffer): Buffer {
  const payload = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const out = Buffer.alloc(payload.length + 8);
  out.writeUInt32BE(body.length, 0);
  payload.copy(out, 4);
  out.writeUInt32BE(crc32(payload), payload.length + 4);
  return out;
}

/** 메타데이터 없는 RGBA PNG. 같은 픽셀이면 항상 같은 바이트가 나온다. */
export function encodePng({ w, h, data }: Image): Buffer {
  if (data.length !== w * h * 4) throw new Error(`PNG 크기 불일치: ${w}x${h}, ${data.length}바이트`);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6], 8);
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) raw.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 8비트 RGB·RGBA, 비월 없는 PNG를 읽는다. 우리가 쓴 것과 Chrome 캡처가 대상이다. */
export function decodePng(png: Buffer): Image {
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const [depth, color, , , interlace] = png.subarray(24, 29);
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0)
    throw new Error('지원하지 않는 PNG 형식');
  const channels = color === 6 ? 4 : 3;
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const size = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = w * channels;
  const lines = new Uint8Array(stride * h);
  const data = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x;
      const left = x >= channels ? (lines[at - channels] ?? 0) : 0;
      const up = y > 0 ? (lines[at - stride] ?? 0) : 0;
      const corner = x >= channels && y > 0 ? (lines[at - stride - channels] ?? 0) : 0;
      const value = (raw[y * (stride + 1) + 1 + x] ?? 0) + predict(filter, left, up, corner);
      lines[at] = value;
      data[(y * w + Math.floor(x / channels)) * 4 + (x % channels)] = value;
    }
  }
  return { w, h, data };
}

function predict(filter: number, left: number, up: number, corner: number): number {
  if (filter === 0) return 0;
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return (left + up) >> 1;
  const p = left + up - corner;
  const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
  return a <= b && a <= c ? left : b <= c ? up : corner;
}
