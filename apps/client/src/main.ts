import type { Camper, Perch, SeatTicket } from '@caravan/shared';
import {
  CAMPER,
  canRest,
  exteriorCode,
  FIRST_HOME,
  floorplan,
  footing,
  isRest,
  ONLY_HOME,
  paintCode,
  ROAD_ROOM,
  settled,
  sitsAt,
  TEXELS_PER_METER,
} from '@caravan/shared';
import { TexelCamera } from './engine/camera.ts';
import { clock } from './engine/clock.ts';
import { heroAt } from './engine/dither.ts';
import type { View } from './engine/framing.ts';
import { blend, framed, viewAt } from './engine/framing.ts';
import type { Lens } from './engine/lens.ts';
import { onTexels, PITCH_DEG, texelScale } from './engine/lens.ts';
import type { Measurement, Pace } from './engine/measure.ts';
import { measure } from './engine/measure.ts';
import type { Params } from './engine/params.ts';
import { parseParams } from './engine/params.ts';
import { createPicture } from './engine/pipeline.ts';
import type { Tier } from './engine/quality.ts';
import { QUALITY, TierPicker } from './engine/quality.ts';
import type { Backend } from './engine/renderer.ts';
import { createSurface } from './engine/renderer.ts';
import { warm } from './engine/warm.ts';
import { veiled } from './entities/guests.ts';
import type { Hero } from './entities/hero.ts';
import { follow, still, walk } from './entities/hero.ts';
import { watchKeys } from './input/keys.ts';
import { BREATH } from './looks/sheet.ts';
import type { Session, Standing } from './net/session.ts';
import type { Neighbor, ZoneLink } from './net/zone.ts';
import { STAGES } from './scenes/index.ts';
import { travelled } from './scenes/road.ts';
import type { Draft, ParkedVan, Tour } from './scenes/stage.ts';
import { BagPanel } from './ui/bag.tsx';
import { BagModel } from './ui/bagModel.ts';
import { ChatBox } from './ui/chatBox.ts';
import { Curtain } from './ui/curtain.ts';
import { DoorPanel } from './ui/door.tsx';
import { DoorPlates } from './ui/doorPlates.ts';
import { EditPanel } from './ui/edit.tsx';
import { EditModel } from './ui/editModel.ts';
import { EmoteBar } from './ui/emotes.ts';
import { Guide } from './ui/guide.tsx';
import type { Mark } from './ui/markers.ts';
import { boxMark, doorMark, exitMark, Markers, seatMarks } from './ui/markers.ts';
import type { Outside } from './ui/outside.tsx';
import { OutsidePanel } from './ui/outside.tsx';
import { Overheads } from './ui/overheads.ts';
import { PartyPanel } from './ui/party.tsx';
import { PartyModel } from './ui/partyModel.ts';
import { Passage } from './ui/passage.ts';
import { PersonMenu } from './ui/personMenu.ts';
import { PhotoPanel } from './ui/photo.tsx';
import { PhotoModel } from './ui/photoModel.ts';
import { RestPrompt } from './ui/rest.ts';
import { Speech } from './ui/speech.ts';
import { TravelPanel } from './ui/travel.tsx';
import { TravelModel } from './ui/travelModel.ts';

declare global {
  interface Window {
    /** 캡처 도구가 읽는 상태 */
    __caravan?:
      | {
          backend: Backend;
          lens: Lens;
          frames: number;
          tier: Tier;
          hero: Hero | undefined;
          /** 서버와 이어졌는지, 화면에 보일 남들 */
          online: boolean;
          others(): (readonly [id: string, x: number, z: number])[];
          measure(frames: number, pace?: Pace): Promise<Measurement>;
        }
      | { error: string };
  }
}

/** 걷지 않는 견본 장면을 둘러보는 속도, m/s */
const PAN = 3;
const ease = (v: number): number => v * v * (3 - 2 * v);

/** 미리 그려 볼 꾸미기 */
const SAMPLE: Draft = { layout: FIRST_HOME, marked: FIRST_HOME.slice(0, 1), tone: 'aim' };

/** 서버를 기다리는 시간, ms. 넘으면 혼자 걷는다 */
const PATIENCE = 4000;
const SERVER: string =
  import.meta.env.VITE_SERVER ?? (import.meta.env.DEV ? `http://${location.hostname}:2567` : location.origin);

/** 함께 걷는 지역이면 서버에 잇는다. 자리를 정해 둔 견본과 캡처는 혼자다 */
async function link(
  { zone }: Tour,
  params: Params,
  greet: (link: ZoneLink) => void,
): Promise<Session | undefined> {
  if (!zone || params.alone || params.frozenAt !== null || params.hero || params.inside > 0) return undefined;
  try {
    const [{ joinZone, within }, { Session }] = await Promise.all([
      import('./net/join.ts'),
      import('./net/session.ts'),
    ]);
    const join = (seat?: SeatTicket) => joinZone(SERVER, zone, localStorage, seat);
    return new Session(await within(PATIENCE, join()), join, greet);
  } catch (error) {
    console.info('서버에 잇지 못해 혼자 걷는다:', error instanceof Error ? error.message : error);
    return undefined;
  }
}

/** 다 들어와 있는 내 차. 꾸밀 수 있는 것은 이때뿐이다 */
function homeOf(link: ZoneLink, { within, home }: Hero): { x: number; layout: string } | undefined {
  if (!link.alive || within < 1 || home !== link.own) return undefined;
  const door = [...link.doors()].find(({ mine }) => mine);
  const van = [...link.campers].find(([key]) => key === home)?.[1];
  return door && van && { x: door.x - floorplan([], 0).door.x, layout: van.layout };
}

/** 길에 선 내 차의 원점과 겉모습. 주차장에 있으면 없다 */
function vanOf(link: ZoneLink): { x: number; paint: string; exterior: string } | undefined {
  const door = link.alive ? [...link.doors()].find(({ mine }) => mine) : undefined;
  const van = door && [...link.campers].find(([key]) => key === door.key)?.[1];
  if (!van || door.parked) return undefined;
  return { x: door.x - floorplan([], 0).door.x, paint: van.paint, exterior: van.exterior };
}

/** 겉모습을 고르는 동안에는 내 화면의 내 차만 고른 대로 보인다 */
function* repainted(link: ZoneLink, draft: Outside | undefined): Iterable<readonly [string, ParkedVan]> {
  for (const [key, camper] of link.campers) {
    const { spot, owner, layout, paint, exterior, box }: Camper = camper;
    const now = { spot, owner, layout, paint, exterior, box };
    const mine = draft && key === link.own;
    yield [
      key,
      mine ? { ...now, paint: paintCode(draft.paint), exterior: exteriorCode(draft.exterior) } : now,
    ];
  }
}

/** 이어지지 않은 동안 알리는 글 */
const NEWS: Readonly<Record<Standing, string>> = {
  on: '',
  lost: '다시 잇는 중이에요…',
  taken: '다른 창에서 들어와 이 창은 쉬고 있어요. 새로 고치면 여기로 옮겨요',
  alone: '서버와 끊겨 혼자 걷고 있어요. 새로 고치면 다시 이어요',
};

async function start(host: HTMLElement, curtain: Curtain): Promise<void> {
  const params = parseParams(location.search);
  const factory = STAGES[params.scene];
  if (!factory) throw new Error(`장면 없음: ${params.scene}. 가능한 값: ${Object.keys(STAGES).join(', ')}`);
  const { renderer, backend, size } = await createSurface(host, params.forceWebGL);
  renderer.shadowMap.enabled = true;
  const stage = await factory(params);
  const view = new TexelCamera();
  const around = stage.fog && stage.air && { fog: stage.fog, air: stage.air };
  const paint = (tier: Tier) => {
    stage.mirror?.resolution(QUALITY[tier].mirror, view.camera);
    return createPicture(renderer, stage.scene, view.camera, params.view, QUALITY[tier], around);
  };
  const picker = params.quality === 'auto' ? new TierPicker() : undefined;
  let tier: Tier = params.quality === 'auto' ? 'high' : params.quality;
  let picture = paint(tier);
  const steer = watchKeys();
  const { walk: tour } = stage;
  let hero = tour?.start;
  const speech = new Speech();
  const online = (): Session => {
    if (!session) throw new Error('서버와 이어지지 않았다');
    return session;
  };
  const party = new PartyModel(
    () => online().link,
    (name) => online().follow(name),
  );
  const travel = new TravelModel(() => online().link);
  const session: Session | undefined =
    tour &&
    (await link(tour, params, (link) => {
      link.onSaid(({ from, text }) => speech.hear(from, text, performance.now()));
      link.onEmoted(({ from, kind }) => speech.hear(from, kind, performance.now()));
      link.onInvited((invited) => party.invited(invited, performance.now()));
      link.onPartySaid((said) => party.hear(said, performance.now()));
      travel.heard(undefined, 0);
      link.onDeparting((departing) => travel.heard(departing, performance.now()));
    }));
  const look = await session?.link.look;
  // 옷을 굽지 못해도 걷는 데는 지장이 없다. 까닭은 옷장이 적는다
  if (look) await tour?.dress?.(look).catch(() => {});
  /** 사진 모드에서 한꺼번에 감추는 판들. 자리는 host를 따른다 */
  const panels = document.createElement('div');
  panels.style.display = 'contents';
  host.append(panels);
  const plates = session && new DoorPlates(panels);
  const heads = session && new Overheads(panels, speech);
  const chat =
    session &&
    new ChatBox(panels, (text, toParty) =>
      toParty ? session.link.sayToParty(text) : session.link.say(text),
    );
  const mates = session && new PartyPanel(panels, party);
  const traveler = session && new TravelPanel(panels, travel);
  const emotes =
    session &&
    new EmoteBar(panels, (kind) => {
      session.link.emote(kind).then(
        (reply) => {
          if (!reply.ok && reply.reason === 'fast') chat?.tell('조금 천천히 해 주세요');
        },
        () => {},
      );
    });
  const menu = session && new PersonMenu(panels, renderer.domElement, () => session.link);
  const bag = session && new BagModel(() => session.link);
  const edit = session && bag && new EditModel(() => session.link, bag);
  const editor = edit && new EditPanel(panels, renderer.domElement, edit);
  const door = session && new DoorPanel(panels, (to) => session.link.allow(to));
  const painter =
    session &&
    new OutsidePanel(panels, {
      paint: (to) => session.link.paint(to),
      exterior: (to) => session.link.outfit(to),
    });
  /** 고른 자리에 앉는다. 이어져 있으면 서버가 정하고, 혼자면 바로 앉는다 */
  const take = (perch: Perch): void => {
    if (!session?.link.alive) {
      if (hero && session?.standing !== 'lost') hero = { ...hero, ...settled(hero, perch), clip: perch.rest };
      return;
    }
    session.link.rest(perch.id).then(
      (reply) => {
        if (reply.ok) chat?.tell('걸으면 일어나요');
        else if (reply.reason === 'taken') chat?.tell('다른 사람이 있는 자리예요');
        else if (reply.reason === 'fast') chat?.tell('조금 천천히 해 주세요');
      },
      () => {},
    );
  };
  const rester = tour?.perches && params.frozenAt === null ? new RestPrompt(panels, take) : undefined;
  const markers = rester && new Markers(panels);
  const guide = tour && params.frozenAt === null ? new Guide(panels) : undefined;
  let painting = false;
  let editing = false;
  let barred: string | undefined;
  const panel = bag && new BagPanel(panels, bag);
  const photo = new PhotoModel();
  const photographer =
    tour && params.frozenAt === null
      ? new PhotoPanel(host, panels, photo, () => !editing && !painting && !bag?.open.value)
      : undefined;
  let others: (readonly [id: string, who: Neighbor])[] = [];
  const pan = { ...stage.focus, ...params.focus };
  const passage = new Passage(host, panels);
  /** 길에 오른 때, 초 */
  let left = params.riding ? 0 : undefined;
  /** 그림에서 앞으로 달려온 거리, m. 판과 셈은 모두 제자리의 x를 쓴다 */
  let run = 0;
  /** 마지막으로 그린 화면의 눈. 첫 그림부터 달리는 차 안이면 걷을 옛 풍경이 없다 */
  let shown: Lens | undefined;
  /** 셰이더를 미리 만드는 동안 서 있는 척하는 곳. 서버의 자리보다 먼저다 */
  let rehearsal: { readonly within: number; readonly home: string } | undefined;
  /** 지금 볼 곳과 다가간 정도 */
  const watch = (now: number, dt: number, t: number): View & { near: number } => {
    const held = steer();
    // 사진을 찍는 동안에는 서 있고, 이동 키는 구도를 옮긴다
    const keys = photo.on.value ? { x: 0, z: 0, fast: false } : held;
    if (photo.on.value) photo.steer(held, dt);
    if (!tour || !hero) {
      pan.x += keys.x * PAN * dt;
      pan.z += keys.z * PAN * dt;
      return { focus: pan, pitch: stage.pitch ?? PITCH_DEG, near: 0 };
    }
    const standing = session?.standing ?? 'alone';
    if (rehearsal) hero = { ...hero, ...rehearsal };
    else if (session?.link.alive) {
      const next = session.link.frame(now, keys);
      if (next) hero = follow(hero, next, dt);
    } else if (standing === 'alone') {
      if (params.frozenAt === null) hero = walk(hero, keys, dt, tour.place);
    } else hero = follow(hero, { ...hero, gait: isRest(hero.gait) ? hero.gait : 'idle' }, dt); // 여기서 걸어도 서버의 자리로 되돌아간다
    if (session && painter) {
      painter.update(hero, vanOf(session.link), size.height);
      // 가방과 겉모습도 하나만 연다
      if (painter.on.value && bag?.open.value) (painting ? painter : bag).toggle(false);
      if (painter.on.value && !painting) chat?.tell('');
      painting = painter.on.value;
    }
    if (session?.link.alive) {
      const riding = session.link.zone === ROAD_ROOM;
      if (shown && riding !== (left !== undefined)) {
        // 아직 아무것도 옮기지 않았다. 직전의 화면을 한 번 더 그려 담는다
        picture.render(shown, size.width, size.height);
        passage.fade(renderer.domElement);
      }
      left = riding ? (left ?? t) : undefined;
      tour.ride?.(riding);
    }
    const scale = texelScale(size.height) + 1;
    const grid = TEXELS_PER_METER * scale;
    // 화면 픽셀에 맞춰 끊어야 차 안이 떨리지 않는다
    run = tour.slide?.(left === undefined ? 0 : Math.round(travelled(t - left) * grid) / grid) ?? 0;
    if (session?.link.alive) {
      tour.park?.(repainted(session.link, painter?.draft.value));
    }
    if (session && edit) {
      const van = homeOf(session.link, hero);
      const near = others.flatMap(([, who]) =>
        // 앉은 사람은 가구 위에 있어 길을 재지 못한다. 서버가 일어설 자리를 보고 정한다
        who.home === hero?.home && who.within === 1 && !isRest(who.gait) ? [who] : [],
      );
      const people = van ? [footing(hero), ...near].map(({ x, z }) => ({ x: x - van.x, z })) : [];
      edit.update(van?.layout ?? '', people);
      // 가방과 꾸미기는 하나만 연다. 나중에 연 것이 남는다
      if (edit.on.value && bag?.open.value) (editing ? edit : bag).toggle(false);
      // 조작 안내가 판 뒤로 비치지 않게 거둔다
      if (edit.on.value && !editing) chat?.tell('');
      editing = edit.on.value;
      tour.arrange?.(edit.preview.value);
    }
    if (session) {
      // 다시 잇는 동안에는 남들이 본 자리에 서 있는다. 포기하면 떠난 것으로 본다: 허깨비를 남기지 않는다
      if (session.link.alive) others = [...session.link.others()];
      else if (standing === 'lost' || standing === 'on')
        others = others.map(([id, who]) => [id, { ...who, gait: isRest(who.gait) ? who.gait : 'idle' }]);
      else others = [];
      tour.meet?.(others, dt, t);
      chat?.keep(NEWS[standing]);
    }
    // 고른 가구의 테두리까지 그려 둔다
    if (rehearsal) tour.arrange?.(rehearsal.within === 1 ? SAMPLE : undefined);
    heroAt.value.set(hero.x + run, hero.y + 0.95, hero.z);
    const posed = photo.posed(hero);
    tour.show(still(posed.clip) ? { ...posed, phase: t / BREATH } : posed);
    const near = ease(hero.within);
    const outside = viewAt(tour.usual, tour.zones, hero);
    const view = tour.indoors ? blend(outside, framed(tour.indoors(hero), hero), near) : outside;
    return photo.framed(
      { focus: { ...view.focus, ...params.focus }, pitch: view.pitch, near },
      hero,
      texelScale(size.height) + near,
      tour.place.street.bounds,
    );
  };

  const began = performance.now();
  let last = began;
  let drawn = 0;
  const renderFrame = (): Lens => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const t = params.frozenAt ?? (now - began) / 1000;
    clock.value = t;
    const { focus: here, pitch, near } = watch(now, dt, t);
    const focus = run ? { ...here, x: here.x + run } : here;
    stage.update?.(t);
    // 첫 두 프레임은 둘 다 그려야 빈 그림자 지도가 보이지 않는다
    const all = drawn < 2 || !QUALITY[tier].shareShadows;
    stage.air?.update(focus, all || drawn % 2 === 0);
    stage.lamps?.update(focus, all || drawn % 2 === 1);
    drawn++;
    const seen = view.aim(
      QUALITY[tier].tiny ? onTexels(focus) : focus,
      size.width,
      size.height,
      // 작은 그림을 늘리는 단계에서는 배율이 정수여야 한다
      (QUALITY[tier].tiny ? Math.round(near) : near) + photo.zoom.value,
      pitch,
    );
    picture.render(seen, size.width, size.height);
    shown = seen;
    const back = <P extends { readonly x: number }>(at: P): P => ({ ...at, x: at.x - run });
    const lens = run ? { ...seen, focus: back(seen.focus), position: back(seen.position) } : seen;
    photographer?.update(renderer.domElement, lens.scale, size.height);
    if (hero && rester) {
      const box = session?.link.alive && hero.within === 0 ? session.link.box() : undefined;
      bag?.approach(box);
      const alive = session?.link.alive;
      const busy = bag?.open.value || editing || painting || !canRest(hero) || session?.standing === 'lost';
      const perches = busy ? [] : ((alive ? session?.link.perches() : tour?.perches?.(hero.home)) ?? []);
      const near = others.flatMap(([, who]) => (who.home === hero?.home ? [who] : []));
      // 앉거나 꾸미는 동안에는 화살표를 거둔다
      const marks: Mark[] = busy || isRest(hero.gait) ? [] : seatMarks(perches, near);
      if (!busy && hero.within === 0) {
        const doors = alive
          ? [...(session?.link.doors() ?? [])]
          : (tour?.place.homes ?? []).map(({ id, door }) => ({
              key: id,
              x: door.x,
              opens: true,
              parked: true,
            }));
        for (const { key, x, opens, parked } of doors) {
          if (opens) marks.push(doorMark(key, x));
          if (!parked) marks.push(boxMark(key, x));
        }
      } else if (!busy && hero.within === 1 && !session?.link.trip) {
        const home = alive ? undefined : tour?.place.homes?.find(({ id }) => id === hero?.home);
        const door = alive
          ? [...(session?.link.doors() ?? [])].find(({ key }) => key === hero?.home)
          : home?.door;
        if (door) marks.push(exitMark(door.x));
      }
      markers?.update(footing(hero), marks, lens, size.height);
      const { x, w, front } = CAMPER.box;
      const middle = (box?.at ?? 0) + (x + w / 2 - CAMPER.size[0] / 2) / TEXELS_PER_METER;
      const thing = { label: '나눔 상자', x: middle, y: 0, z: front, go: () => bag?.toggle(true) };
      rester.update(hero, near, perches, lens, size.height, now, box && !busy ? thing : undefined);
    }
    if (hero && guide) {
      const at = session?.link.alive ? session.link : undefined;
      const decor = at && homeOf(at, hero) ? 'inside' : painter?.reachable ? 'outside' : undefined;
      guide.update({ online: at !== undefined, decor, busy: editing || painting }, size.height);
    }
    if (hero && session) {
      const { home } = hero;
      const me = { ...hero, id: session.link.room.sessionId, name: '', look };
      const doors = session.link.alive ? [...session.link.doors()] : [];
      plates?.update(me, doors, lens, size);
      // 앉아 쉬는 동안에는 문의 판을 거둔다
      const { trip } = session.link;
      const minding = !editing && !trip && !isRest(hero.gait);
      door?.update(me, minding ? doors.find(({ mine }) => mine) : undefined, lens, size.height);
      const before = barred?.split(' ');
      barred = session.link.barred;
      if (barred && before && barred.split(' ').some((key) => !before.includes(key)))
        chat?.tell('차 주인이 내보냈어요');
      // 다른 차 안의 사람은 창에만 비친다. 이름도 메뉴도 뜨지 않는다
      const company = party.mates.value;
      const them = others.flatMap(([id, who]) =>
        veiled(who, home) ? [] : [{ ...who, id, mate: company.some((mate) => mate.id === id) }],
      );
      heads?.update(me, them, lens, size.height, now);
      const { alive, party: roster } = session.link;
      if (alive && roster) party.update(roster, now);
      mates?.fit(size.height);
      if (alive) {
        const at = hero;
        const wheel = isRest(at.gait) && session.link.perches().find((perch) => perch.wheel);
        const driving = wheel && sitsAt(wheel, at) ? wheel : undefined;
        const arrived = travel.update({ ...at, driving: driving !== undefined && !editing }, now);
        if (arrived) chat?.tell(`${arrived}에 도착했어요`);
        const picking = travel.shown.value?.at === 'wheel' && driving;
        traveler?.fit(lens, size, picking ? { x: picking.x, y: -0.12, z: 0 } : undefined);
      }
      chat?.gather(company.length > 0);
      chat?.fit(size.height);
      emotes?.fit(size.height);
      if (bag) bag.home.value = hero.within > 0.5 && hero.home === session.link.own;
      panel?.fit(size.height);
      menu?.update(me, them, lens, size.height);
      editor?.update(lens, homeOf(session.link, hero)?.x ?? 0, size.height);
    }
    return lens;
  };

  let frames = 0;
  const loop = (): void => {
    const before = last;
    const lens = renderFrame();
    if (picker?.push(last - before)) {
      tier = picker.tier;
      picture.dispose();
      picture = paint(tier);
      console.info(`품질을 ${tier}로 낮춘다`);
    }
    window.__caravan = {
      backend,
      lens,
      frames: ++frames,
      tier,
      hero,
      online: session?.link.alive ?? false,
      others: () => others.map(([id, { x, z }]) => [id, x, z] as const),
      measure: measureAlone,
    };
  };
  const measureAlone = async (count: number, pace?: Pace): Promise<Measurement> => {
    await renderer.setAnimationLoop(null);
    try {
      return await measure(renderer, renderFrame, count, pace);
    } finally {
      await renderer.setAnimationLoop(loop);
    }
  };
  // 밖과 문 앞과 차 안. 실내 재질도 미리 만들어야 문 앞에서 멈칫하지 않는다
  const start = hero;
  const home = session?.link.own || ONLY_HOME;
  const stops =
    tour?.indoors && start ? [{ within: 0, home: '' }, ...[0.5, 1].map((within) => ({ within, home }))] : [];
  await warm(
    renderer,
    stage.scene,
    () => {
      for (const stop of [undefined, ...stops]) {
        rehearsal = stop;
        // 프레임 번호를 넘기지 않으면 three는 두 번째부터 장면을 그리지 않는다
        renderer.updateFrame();
        renderFrame();
      }
    },
    (done) => curtain.progress(done),
  );
  rehearsal = undefined;
  tour?.arrange?.(undefined);
  hero = start;
  drawn = 0;
  curtain.lift(params.frozenAt !== null);
  await renderer.setAnimationLoop(loop);
}

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('#app이 없다');
const curtain = new Curtain();
start(app, curtain).catch((cause: unknown) => {
  console.error(cause);
  curtain.lift(true);
  window.__caravan = { error: String(cause) };
  app.textContent = '화면을 시작하지 못했습니다. WebGPU나 WebGL2를 지원하는 최신 브라우저가 필요합니다.';
});
