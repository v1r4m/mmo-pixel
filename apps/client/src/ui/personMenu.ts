import type { CamperReply, PartyReply, PersonReply, ReportReason } from '@caravan/shared';
import { PARTY_SIZE, TEXELS_PER_METER } from '@caravan/shared';
import type { Lens } from '../engine/lens.ts';
import { onScreen } from '../engine/lens.ts';
import type { ZoneLink } from '../net/zone.ts';
import { EM, FAMILY, INK, LINE, letterScale, loadFont } from './font.ts';
import type { Head } from './overheads.ts';
import { tall } from './overheads.ts';

/** 몸을 누른 것으로 치는 반폭, m */
const HALF = 0.4;
const REASONS: readonly (readonly [ReportReason, string])[] = [
  ['abuse', '욕설이나 괴롭힘'],
  ['spam', '도배'],
  ['name', '이름이 불쾌해요'],
];

const NOT_NOW = {
  fast: '잠시 뒤에 다시 해 주세요',
  bad: '지금은 할 수 없어요',
  late: '지금은 할 수 없어요',
  full: '일행의 자리가 없어요',
  busy: '이미 다른 일행이 있어요',
} as const;

/** 화면의 한 점(물리 픽셀)에 선 사람. 겹치면 앞사람 */
export function pick(
  [px, py]: readonly [number, number],
  me: Head,
  others: readonly Head[],
  lens: Lens,
): Head | undefined {
  return others
    .filter((who) => {
      if (who.within > 0.5 !== me.within > 0.5) return false;
      const { x, y, z } = who;
      const [left, bottom] = onScreen(lens, { x: x - HALF, y, z });
      const [right, top] = onScreen(lens, { x: x + HALF, y: y + tall(who) / TEXELS_PER_METER, z });
      return px >= left && px <= right && py >= top && py <= bottom;
    })
    .sort((a, b) => b.z - a.z)[0];
}

type Link = Pick<ZoneLink, 'about' | 'block' | 'report' | 'kick' | 'own' | 'party' | 'invite'>;

/** 사람을 누르면 뜨는 작은 창: 일행으로 부르기, 말 가리기와 신고, 내 차에서는 내보내기 */
export class PersonMenu {
  readonly #panel = document.createElement('div');
  readonly #link: () => Link;
  readonly #canvas: HTMLElement;
  #scene: { me: Head; others: readonly Head[]; lens: Lens; height: number } | undefined;
  /** 열 때마다 는다. 늦게 온 답이 다른 사람의 창을 고치지 않게 한다 */
  #turn = 0;

  constructor(host: HTMLElement, canvas: HTMLElement, link: () => Link) {
    this.#link = link;
    this.#canvas = canvas;
    this.#panel.setAttribute('role', 'dialog');
    this.#panel.hidden = true;
    host.append(this.#panel);
    void loadFont();
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const who = this.#under(e);
      if (who) void this.#open(who, e.clientX, e.clientY);
      else this.#close();
    });
    canvas.addEventListener('pointermove', (e) => {
      canvas.style.cursor = this.#under(e) ? 'pointer' : '';
    });
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape') this.#close();
    });
  }

  update(me: Head, others: readonly Head[], lens: Lens, height: number): void {
    // 차를 드나들면 그 자리의 이야기가 끝난다
    if (this.#scene && this.#scene.me.home !== me.home) this.#close();
    this.#scene = { me, others, lens, height };
  }

  #under(e: PointerEvent): Head | undefined {
    if (!this.#scene) return undefined;
    const { left, top } = this.#canvas.getBoundingClientRect();
    const at = [(e.clientX - left) * devicePixelRatio, (e.clientY - top) * devicePixelRatio] as const;
    const { me, others, lens } = this.#scene;
    return pick(at, me, others, lens);
  }

  #close(): void {
    this.#turn++;
    this.#panel.hidden = true;
    this.#panel.style.display = 'none';
  }

  async #open({ id, name }: Head, x: number, y: number): Promise<void> {
    this.#close();
    const turn = this.#turn;
    const reply = await this.#ask(this.#link().about(id));
    if (turn !== this.#turn) return;
    const px = letterScale(this.#scene?.height ?? 1080) / devicePixelRatio;
    const wide = 130 * px;
    this.#panel.hidden = false;
    this.#panel.style.cssText = `position:absolute;box-sizing:border-box;width:${wide}px;padding:${5 * px}px;background:${INK.plate};border:${px}px solid ${INK.line};color:${INK.text};font:${EM * px}px/${LINE * px}px ${FAMILY};word-break:keep-all;user-select:none`;
    if (reply.ok) this.#home(id, name, reply.blocked);
    else this.#fill(name, '지금은 할 수 없어요', []);
    // 가장 긴 화면(신고 까닭)이 들어갈 자리를 남긴다
    this.#panel.style.left = `${Math.round(Math.min(x, innerWidth - wide - 4 * px))}px`;
    this.#panel.style.top = `${Math.round(Math.min(y, innerHeight - 100 * px))}px`;
  }

  #home(id: string, name: string, blocked: boolean, note = ''): void {
    this.#fill(name, note, [
      ...(this.#lone(id) ? [['일행으로 부르기', () => this.#invite(id, name, blocked)] as const] : []),
      ...(this.#hosting(id) ? [['내보내기', () => this.#kick(id, name, blocked)] as const] : []),
      [
        blocked ? '다시 듣기' : '말 가리기',
        () =>
          this.#run(name, this.#link().block(id, !blocked), (now) =>
            this.#home(id, name, now, now ? '이제 말이 보이지 않아요' : '다시 말이 보여요'),
          ),
      ],
      [
        '신고',
        () =>
          this.#fill(name, '무엇 때문인가요?', [
            ...REASONS.map(
              ([reason, label]) =>
                [
                  label,
                  () =>
                    this.#run(name, this.#link().report(id, reason), (now) =>
                      this.#home(id, name, now, '신고했어요. 고마워요'),
                    ),
                ] as const,
            ),
            ['그만두기', () => this.#home(id, name, blocked)],
          ]),
      ],
    ]);
  }

  /** 내가 부를 수 있는 사람인지: 아직 일행이 아니고 자리가 남았다 */
  #lone(id: string): boolean {
    const { party } = this.#link();
    return !!party && party.length + 1 < PARTY_SIZE && !party.some((mate) => mate.id === id);
  }

  async #invite(id: string, name: string, blocked: boolean): Promise<void> {
    const turn = this.#turn;
    this.#fill(name, '…', []);
    const reply = await this.#link()
      .invite(id)
      .catch((): PartyReply => ({ ok: false, reason: 'bad' }));
    if (turn !== this.#turn) return;
    if (reply.ok) this.#fill(name, '함께 다니자고 했어요', []);
    else this.#home(id, name, blocked, NOT_NOW[reply.reason]);
  }

  /** 내 차 안에서 내 손님을 보고 있는지 */
  #hosting(id: string): boolean {
    const { own } = this.#link();
    const guest = this.#scene?.others.find((who) => who.id === id);
    return own !== '' && this.#scene?.me.home === own && guest?.home === own;
  }

  async #kick(id: string, name: string, blocked: boolean): Promise<void> {
    const turn = this.#turn;
    this.#fill(name, '…', []);
    const reply = await this.#link()
      .kick(id)
      .catch((): CamperReply => ({ ok: false, reason: 'bad' }));
    if (turn !== this.#turn) return;
    // 떠난 사람에게는 '내보내기'가 다시 뜨지 않는다
    if (reply.ok) this.#fill(name, '내보냈어요. 출입을 다시 정할 때까지 들어오지 못해요', []);
    else this.#home(id, name, blocked, '지금은 할 수 없어요');
  }

  /** 답을 기다리는 동안 두 번 누르지 못하게 한다 */
  async #run(name: string, asked: Promise<PersonReply>, then: (blocked: boolean) => void): Promise<void> {
    const turn = this.#turn;
    this.#fill(name, '…', []);
    const reply = await this.#ask(asked);
    if (turn !== this.#turn) return;
    if (reply.ok) then(reply.blocked);
    else this.#fill(name, reply.reason === 'fast' ? '잠시 뒤에 다시 해 주세요' : '지금은 할 수 없어요', []);
  }

  #ask(asked: Promise<PersonReply>): Promise<PersonReply> {
    return asked.catch(() => ({ ok: false, reason: 'bad' }) as const);
  }

  #fill(name: string, note: string, choices: readonly (readonly [string, () => unknown])[]): void {
    const line = (text: string, color: string): HTMLElement => {
      const element = document.createElement('div');
      element.textContent = text;
      element.style.color = color;
      return element;
    };
    this.#panel.setAttribute('aria-label', name);
    this.#panel.replaceChildren(
      line(name, INK.warm),
      ...(note ? [line(note, INK.text)] : []),
      ...choices.map(([label, act]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.style.cssText = `display:block;width:100%;margin-top:0.25em;padding:0.17em 0.4em;border:0;background:${INK.line};color:inherit;font:inherit;text-align:left;cursor:pointer`;
        button.addEventListener('click', act);
        return button;
      }),
    );
  }
}
