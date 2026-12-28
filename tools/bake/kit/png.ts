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

/** encodePng가 쓴 PNG(RGBA, 필터 없음)만 읽는다. */
export function decodePng(png: Buffer): Image {
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const size = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = w * 4;
  const data = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const at = y * (stride + 1);
    if (raw[at] !== 0) throw new Error('필터를 쓴 PNG는 읽지 않는다');
    data.set(raw.subarray(at + 1, at + 1 + stride), y * stride);
  }
  return { w, h, data };
}
