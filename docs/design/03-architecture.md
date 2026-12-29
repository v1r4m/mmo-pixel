# 03. 기술 구조

## 1. 스택

버전은 2026-12-28 npm 기준이며 lockfile로 고정한다. **Three.js와 Colyseus는 최근 API가 크게 바뀌었다. 기억으로 쓰지 말고 설치된 패키지의 타입 정의와 README를 먼저 확인한다.**

| 영역 | 선택 | 비고 |
|---|---|---|
| 언어 | TypeScript 7.1, Node 22, pnpm 워크스페이스 | TS7에는 JS 컴파일러 API가 없다. 그 API에 기대는 도구(typescript-eslint, schema-codegen)는 쓰지 않는다 |
| 렌더 | three 0.188 (`three/webgpu`, `three/tsl`) | `RenderPipeline` 사용(구 `PostProcessing`). GLSL 문자열 금지, TSL만 |
| 클라이언트 | Vite 8, Preact 11 + signals | UI만 Preact. 게임 루프는 프레임워크 없이 |
| 에셋 | pixelcore 0.4.0 (vendor) | [02](02-art-bible.md) §3 |
| 서버 | Colyseus 0.18 (`@colyseus/core`, `ws-transport`, `schema` 5) | `schema()`/`t.*` 방식 사용, 데코레이터 금지 |
| 클라이언트 SDK | `@colyseus/sdk` 0.18 | 구 `colyseus.js` 아님 |
| DB | PostgreSQL 17, Drizzle ORM 0.45 | 로컬은 Docker Compose |
| 검증 | zod 4 | 콘텐츠와 네트워크 메시지 |
| 품질 | Biome, Vitest, 헤드리스 Chrome 캡처 | |
| 소리 | Web Audio | pixelcore `audio/`로 합성·렌더한 파일 사용 |

물리 엔진은 쓰지 않는다. 바닥 평면 위에서 발 네모(0.4 × 0.2m, 인물이 판이라 앞뒤로 얇다)와 볼록 다각형의 충돌이면 충분하고, 서버와 똑같이 재현하기 쉽다.

## 2. 폴더 구조

```text
mmo-pixel/
├─ CLAUDE.md                 작업 규칙
├─ docs/                     설계, ROADMAP, PROGRESS, LOOP, art/approved
├─ apps/
│  ├─ client/src/
│  │  ├─ main.ts
│  │  ├─ engine/             renderer, camera, lights, sprites, post/, quality
│  │  ├─ world/              zoneLoader, weather, dayNight, backdrop, water
│  │  ├─ entities/           player, enemy, camper(단면 보기), drops
│  │  ├─ looks/              외형 굽기 worker, IndexedDB 캐시, 팔레트 줄
│  │  ├─ net/                접속, 예측, 보간, 방 옮기기
│  │  ├─ input/  audio/
│  │  └─ ui/                 Preact 화면
│  └─ server/src/
│     ├─ index.ts
│     ├─ rooms/              ZoneRoom, RoadRoom
│     ├─ systems/            movement, combat, ai, gather, fishing, camper, chat
│     ├─ services/           auth, session, inventory, camper, travel
│     ├─ db/                 schema, migrations, repositories
│     └─ http/               게스트 발급, 상태 확인
├─ packages/
│  ├─ shared/src/            sim/(이동·충돌), protocol/, state/(schema), math/, constants
│  └─ content/src/           items, furniture, recipes, fish, crops, enemies, weapons, zones/, validate
├─ tools/
│  ├─ bake/                  kit(PNG·노멀·해시), textures/, props/, enemies/, icons/, backdrops/
│  ├─ shot/                  기준 장면 캡처, 버퍼 보기, 비교
│  └─ bots/                  부하 봇
├─ assets/baked/             생성물 (git 제외, `pnpm bake`로 재생성)
└─ vendor/pixelcore/         원본 그대로
```

의존 방향: `apps/* → content → shared`. `shared`는 DOM, Node, three를 모른다. `client`와 `server`는 서로 가져오지 않는다. 경계는 CI 스크립트로 검사한다.

명령: `pnpm dev`(데이터베이스, 서버, 화면을 함께 켠다. 화면만은 `dev:client`, 서버만은 `dev:server`) · `bake` · `check`(타입, Biome, 테스트, 콘텐츠, 경계) · `shot <장면|all>` · `bots <수> <분>` · `db:up` · `db:down` · `db:generate`(스키마를 고친 뒤) · `db:migrate`. `check`의 서버 시험에는 `db:up`이 먼저 필요하다

## 3. 맵과 콘텐츠

지역은 `packages/content/src/zones/<id>.ts`의 레시피다. 크기 160 × 120m. 시각물과 충돌이 **같은 정의**에서 나와 어긋나지 않는다.

```ts
defineZone({ id: 'neon-shallows', size: [160, 120], palette: 'neon', seed: 11,
  ground: [...], buildings: [...], props: [...], water: [...], lights: [...],
  campSpots: [...12개], gatherNodes: [...], fishing: [...], spawns: [...], cameraZones: [...], landmarks: [...3개] })
```

- 충돌: 볼록 다각형 + 높이 구역(계단, 경사). 1층 구조이며 다리 밑과 위를 동시에 걷는 지형은 만들지 않는다
- 기하: 상자·압출·판·배관을 재질별로 병합해 구역(20 × 20m) 단위로 컬링. 반복 소품은 인스턴싱
- 검사: 모든 캠프 자리와 채집 지점이 시작점에서 걸어서 닿는지, 금지 필드(`daily`, `weekly`, `expiresAt`, `stamina`, `durability` 등)가 없는지, 모든 **가구 재료**에 생활과 전투 획득처가 있는지. 뒤의 둘은 `content/src/validate.ts`가 하고 `pnpm check`에서 돈다. 형식은 `content/src/schema.ts`(zod, 적지 않은 필드는 거절)이며 화면에는 싣지 않는다: 데이터 파일은 형만 가져간다

## 4. 클라이언트

**프레임 순서**: 입력 → 예측 → 원격 보간 → 애니메이션 → 광원 선별 → 그림자 → 바닥 반사(½) → 장면(색, 발광, 깊이) → 심도 → 갓레이 → 블룸 → LUT → UI

**성능 예산** (M1, 1080p, 40명): CPU 5ms, GPU 10ms, 그리기 호출 400 이하, 텍스처 512MB 이하, 첫 로딩 15MB 이하.
품질 3단계를 자동으로 고른다. 높음: 전체 / 중간: 반사 ¼, 갓레이 끔 / 낮음: 저해상도 렌더(B안), 반사 끔.
인물은 외형 아틀라스 배열을 쓰는 인스턴스 메시로 묶어 그린다.

**네트워크 표현**: 내 이동은 즉시 예측하고 서버 결과로 보정(1m 초과는 순간이동, 그보다 작으면 100ms에 95%를 좁힌다). 남은 100ms 과거를 보간. 공격은 즉시 동작을 재생하되 피해 숫자와 피격 효과는 서버 확인 후에 띄운다.

## 5. 서버

### 5.1 구성

```text
브라우저 ──HTTPS──> /auth/guest, /health ┐
        ──WSS────> Colyseus              ├─ Node 프로세스 1개 ──> PostgreSQL
                   ├─ ZoneRoom × 채널     │
                   └─ RoadRoom × 여행 차량 ┘
```

1단계에는 Redis를 넣지 않는다. 방끼리 직접 참조하지 않고 `services/`만 거치므로 나중에 나눌 수 있다.

### 5.2 방

| | ZoneRoom | RoadRoom |
|---|---|---|
| 단위 | 지역 × 채널 | 출발한 캠핑카 1대 |
| 정원 | 40 (일행 합류용 4석 예비 포함) | 8 |
| 수명 | 비면 60초 후 종료(지역당 1개 상주는 아직. 첫 사람이 올 때 연다) | 도착하면 종료 |
| 내용 | 이동, 전투, 채집, 캠프 | 실내 이동, 가구, 요리, 채팅 |

실내 인물은 있는 차의 열쇠(`home`)와 **땅 위의 좌표**를 갖는다(M3-2a에서 결정). 차가 놓인 x만 주면 `floorplan`이 그 자리의 바닥과 문을 만들므로 ZoneRoom과 RoadRoom(x 400)이 같은 실내 코드를 쓴다. 차 기준 상대 좌표보다 문을 지나는 셈과 화면이 단순하다. 사람이 탄 차는 자리를 옮기지 않는다. 저마다 열리는 문이 다르므로 걸을 수 있는 곳은 사람마다 `Camp.placeFor`가 정하고, 예측도 같은 것을 쓴다.

### 5.3 시뮬레이션

- `setFixedTimestep` 20Hz, 상태 전송 20Hz. 입력은 `defineInput`의 순번 버퍼로 받아 틱마다 소비
- `shared/sim`의 순수 함수를 양쪽이 같이 쓴다. 틱 시간과 난수는 인자로 받는다
- **SDK의 `Predict`를 쓴다**(M2-3a에서 결정). 내 몸은 `predict.sim`에 감싸 넣고 `x, y, z`만 화면 값으로 부드럽게 한다. `predict.reconciler`는 순간이동 판정에 방향 같은 숫자까지 모두 넣어 맞지 않았다. 남은 `lerp` 100ms
- 다음 틱을 셈하는 데 드는 값(문을 지나는 길, 구르기의 남은 시간 등)을 모두 float64로 보낸다. 입력의 방향은 float32이며 예측도 줄인 값으로 한다. 그래야 양쪽 셈이 마지막 비트까지 같다
- 입력 하나가 한 틱이다. 틱마다 1.02개의 몫이 쌓이고 10개까지 모인다: 끊겼다 몰려온 0.5초는 따라잡고, 더 많이 보내도 빨라지지 않는다. 넘친 입력은 버린다
- 상태는 틱이 끝나자마자 `broadcastPatch()`로 보낸다(`patchRate = null`). 따로 도는 시계에 맡기지 않는다
- 판정은 서버가 한다. 근접은 부채꼴, 못은 선분, 폭죽은 원. 지연 보상은 `allowRewindState`로 최대 200ms
- 관심 영역: 24m 격자에서 내 칸과 이웃 8칸만 `StateView`로 전송. 칸을 2m 넘게 벗어나야 나간 것으로 쳐 경계에서 깜빡이지 않는다. 다음 틱을 셈하는 데만 드는 값(`OWNER` 꼬리표)은 본인에게만 보낸다. 캠핑카 외관은 지역 전체에 전송. 길에 있는 사람에게는 차 안의 사람도 보낸다(창에 비친다). 다른 차 안에 있는 사람과 주차장의 차에는 보내지 않는다
- 낮밤과 날씨는 서버 시각과 지역 시드의 순수 함수. 패킷을 보내지 않는다

### 5.4 상태와 메시지

동기화 상태: `Player{name, look, x, y, z, heading, gait, within, home, hp}`(본인에게만: 다음 틱을 셈하는 값, `own` 내 차, `barred` 나를 내보낸 차들, `party` 일행의 이름과 있는 곳, `mates` 일행의 차들) · `Enemy{id, kind, x, z, facing, anim, hp}` · `Camper{owner(이름), spot(-1은 주차장), access, paint, exterior, lightsOn}`(열쇠는 방이 붙인 번호. DB의 번호는 내보내지 않는다) · `Furniture{id, kind, gx, gy, layer, rot, tint}`(안에 있거나 6m 안일 때만)

개인에게만 가는 것: 인벤토리, 전리품, 채집 지점 상태. 상태에 넣지 않고 메시지로 보낸다.

| 클라이언트 → 서버 | 서버 검사 |
|---|---|
| `input {moveX, moveZ, buttons}` (`aim`은 M5) | 유한한 수, 길이는 셈에서 1로 맞춤, 빠르기는 틱의 몫으로 제한(§5.3). 초당 200개를 넘으면 끊음 |
| `interact {targetId}` | 거리 1.8m, 상태 |
| `fish.cast / fish.tension / fish.end` | 장력 기록이 가능한 값인지, 최소 시간 |
| `craft / cook {recipe}` | 재료, 작업대 거리 |
| `place {opId, item, from, column, row, turn}`, `move {id, column, row, turn}`, `remove {opId, id}` | 자기 차 안인지, 격자, 겹침, 문과 모든 바닥 가구까지의 통로, 그 자리의 사람. `stow`와 몫을 나눠 5초 30번. 규칙은 `shared/layout.ts`의 `trouble` 하나다 |
| `items` | 없음. 가방과 창고에 든 것을 답한다 |
| `stow {opId, item, qty, to}` | 차 안인지, 잔량, 5초 30번. 가방과 창고 사이로 옮기고, DB가 받아들인 뒤의 가방과 창고를 답한다 |
| `share {opId, at, item, qty, to}` | 길에 서서 `at` 차의 나눔 상자에 손이 닿는지(0.55m), 잔량. 누구의 상자든 된다. `stow`와 몫을 나눠 5초 30번. 마지막 하나를 여럿이 집으면 DB에서 상자의 줄을 먼저 잠근 한 사람만 갖고 나머지는 `short`를 받는다. 상자 속은 `Camper.box`로 근처의 모두에게 보이며, 누가 만질 때마다 DB에서 차례로 다시 읽어 적는다 |
| `access {to}` | 자기 차만. DB에 적은 뒤 상태에 반영. 안에 있던 사람은 그대로 있고, 내보냈던 사람은 풀린다. 10초 10번(`block`과 같은 몫) |
| `paint {to}` | 자기 차만. `Paint{colors[3], decals[2]}`의 번호가 고를 수 있는 것인지 본다. DB에 적은 뒤 상태에 반영. 물건이 들지 않아 `opId`가 없고, 여러 번 부탁해도 같다. `access`와 같은 몫 |
| `outfit {to}` | 자기 차만. `Exterior{roof[5], awning, yard[2], lights}`의 번호가 고를 수 있는 것인지 본다. `paint`와 같은 길로 적고 반영하며 몫도 함께 쓴다. 마당의 의자와 상은 길을 막으므로, 그 자리에 서 있던 사람은 옆으로 비켜 세운다 |
| `kick {id}` | 자기 차 안의 남. 문밖으로 걸어 나가고, 주인이 출입을 다시 정할 때까지 그 차에 들어오지 못한다 |
| `rest {at}` | 앉기·눕기·기대기. `at`은 자리의 이름이고, 자리는 가구의 배치와 마당에서 셈한다(`shared/rest.ts`, 저장하지 않음). 있는 곳의 자리인지, 손이 닿는지, 남이 있는지 본다. 먼저 부탁한 한 사람만 앉는다. 5초 10번. 일어서는 것은 부탁이 아니라 이동이다: 걷거나 구르면 `step`이 앉기 전에 섰던 자리로 옮긴다. 앉은 가구가 치워지면 서버가 그 자리에 세운다 |
| `invite {id}`, `answer {id, yes}`, `part` | 일행으로 부르고, 답하고, 떠난다. 같은 채널에 있는 사람만 부른다. 이미 일행이 있으면 `busy`, 넷이 찼으면 `full`, 1분이 지난 부름은 `late`. 나를 가린 사람을 부르면 전하지 않고 받은 척한다. `block`과 같은 몫(`part`는 제한 없음) |
| `follow {name}` | 같은 지역의 다른 채널에 있는 일행에게 간다. 서버가 그 채널의 자리를 예약해 `seat`로 돌려주고, 클라이언트는 그 자리로 새로 이어진다. 자리가 없으면 `full`이고 있던 채널에 남는다. `block`과 같은 몫 |
| `travel {to}`, `stay`, `ready`, `skip` | `travel`은 자기 차 안의 주인만, 갈 수 있는 지역인지. `stay`는 주인이 그만둔다. `ready`는 함께 탄 사람. `skip`은 달리는 차의 주인만. 서버는 `departing`, `staying`, `board`, `trip`으로 알린다 |
| `chat {text, channel}`(`channel`은 `near`나 `party`. 일행의 말은 벽과 채널을 넘어 `party` 메시지로 일행에게만 간다), `emote`, `report`, `block` | 200자, 5초 5개, 금칙어는 별표로 가림. 서로 보이고 집 안팎이 같고 가리지 않은 사람에게만 전함. 감정표현은 말과 같은 몫을 쓴다. `block`은 10초 10번, `report`는 1분 3번이며 신고한 사람이 들은 직전의 말 10개까지 함께 저장 |

모든 메시지는 zod로 검사하고 실패는 무시하고 센다. 아이템을 바꾸는 요청에는 `opId`(UUID)가 붙어 재전송해도 한 번만 처리된다. 아이템은 `services/items.ts`의 `applyItems` 하나로만 바꾼다: 사람을 잠그고 임대를 확인 → 장부에 적기(이미 있는 번호면 여기서 끝) → 가진 것 고치기. 거절된 부탁은 장부에 남지 않으므로 같은 번호로 다시 할 수 있고, 쓰인 번호로 다른 부탁을 하면 거절한다.

### 5.5 방 옮기기

아이템 복제와 "사라진 나"를 막는 핵심 절차다.

1. 주인이 `travel`. 함께 탄 사람이 모두 `ready`이거나 10초가 지나면 서버가 탑승자를 확정한다. 이때부터 그 사람들은 움직이지도 물건을 만지지도 못한다. 문을 지나던 사람과 끊긴 사람은 두고 간다
2. RoadRoom을 만들고 차를 올리고 좌석을 예약한다. 여기까지 어긋나면 DB는 그대로이므로 되돌릴 것이 없다
3. **한 트랜잭션**으로 탑승자와 저마다의 차를 `traveling`으로, 위치를 목적지로 적고 `lease_epoch`를 올린다. 한 사람이라도 권한을 잃었으면 아무도 떠나지 않는다
4. 자리를 각 클라이언트에 건넨다(`board`). 클라이언트는 화면을 유지한 채 연결만 바꾼다. 20초 안에 옮겨 가지 못하면 끊고(4410) 처음부터 다시 잇게 한다
5. 도착: 목적지에서 모두가 앉을 수 있는 채널을 붐비는 곳부터 찾고, 없으면 연다. 차를 먼저 세우고 좌석을 예약해 4를 반복한다. 지역의 방이 권한을 가져가는 순간 `settled`가 된다
6. 3의 앞에서 서버가 꺼지면 모두 떠나온 곳에서, 뒤에서 꺼지면 모두 목적지에서 깬다

기다리는 동안 새로 탄 사람에게도 남은 시간과 함께 묻고, 대답하지 않던 사람이 내리면 남은 사람끼리 바로 떠난다. 주인이 내리거나 끊기면 그만둔다.

클라이언트는 새 방의 첫 상태를 받은 뒤에야 화면을 넘긴다. 길 위의 땅(`ROAD`)은 지역과 겹치지 않는 x 400에 있어, 화면은 한 장면 안에 길을 함께 지어 두고 차와 카메라만 옮긴다. 실내는 한 프레임도 바뀌지 않는다.

RoadRoom은 따로 만든 방이 아니라 `ZoneRoom`을 `content`의 `ROAD` 땅(차 한 대, 열리지 않는 문)으로 연 것이다. 실내의 규칙이 모두 같다. 서버에서 차는 제자리에 있고, 달린 거리는 화면만 안다: 그릴 때 차와 사람과 카메라를 함께 앞으로 옮기고(`Tour.slide`) 판과 셈은 제자리의 x를 쓴다. 서버가 잡아 준 자리로만 들어간다. 달리는 중에 새로 고치거나 다른 지역의 이름으로 들어오면, 매치메이커가 거절하면서 있어야 할 곳(`Elsewhere`)을 알려 주고 클라이언트가 그리로 간다.

**임대**: 캐릭터와 차마다 `lease_owner`(방)와 `lease_epoch`가 있다. 모든 쓰기는 `WHERE lease_epoch = 내 값`을 달고, 0행이면 그 방은 권한을 잃은 것이므로 해당 플레이어를 내보낸다. 같은 계정의 두 번째 접속은 첫 접속을 끊는다.

### 5.6 저장

- 아이템·가구·제작: **즉시 트랜잭션.** DB가 성공한 뒤 메모리와 클라이언트에 반영
- 위치·체력: 30초마다, 끊길 때, 나갈 때. 집 안이면 문 앞으로 적는다. 갑자기 꺼지면 길어야 30초 전 자리로 돌아간다
- 작물: `planted_at`, `watered_at`만 저장하고 자란 정도는 계산
- 연결 끊김: 자리를 30초 맡아 둔다(`allowReconnection`). 그동안 모습은 그 자리에 서 있는다. 돌아올 때는 SDK의 자동 재접속 대신 **새 접속이 자리를 물려받는다**(`client/net/session.ts`): 새로 고침, 회선 끊김, 서버 재시작이 모두 같은 길을 탄다. 밀려난 쪽(닫기 번호 4409)은 다시 잇지 않는다. 매치메이커가 방을 고르기 전에 옛 접속을 끊어 정원의 자리를 비우므로(`makeWay`) 꽉 찬 방에서 새로 고쳐도 있던 채널로 돌아간다. 채널은 붐비는 곳부터 채운다. 모르는 사람은 36명까지만 받고 나머지 4석은 일행을 따라오는 사람의 몫이다(`ZoneRoom.admit`). 다만 새로 고친 사람이 돌아오는 짧은 틈에는 남이 그 몫에 앉을 수 있다. 채널은 서버가 고르므로 방을 만들거나 번호로 들어오는 길은 닫아 둔다(`exposedMethods`). 차는 자리가 비워지고 5분 뒤 정리(안의 손님은 문 앞에 선다), 주인이 다른 채널로 가면 바로 정리. 난 자리는 주차장에서 먼저 기다린 차가 받는다. 사람이 탄 차는 모두 내릴 때까지 기다린다. 채널마다의 배정은 메모리에만 있다

## 6. DB

| 표 | 주요 열 |
|---|---|
| `accounts` | id, token_hash, recovery_hash, created_at, banned_at |
| `characters` | id, account_id UNIQUE, name UNIQUE, look jsonb, zone_id, x, z, status, lease_owner, lease_epoch |
| `campers` | id, character_id UNIQUE, zone_id, status, paint jsonb, exterior jsonb, access, lease_owner, lease_epoch |
| `item_stacks` | id, owner_kind(`bag`/`storage`/`box`), owner_id, item_id, qty CHECK > 0, UNIQUE(owner_kind, owner_id, item_id) |
| `furniture` | id, camper_id, kind, at_column, at_row, turn. 층은 가구의 종류가 정한다. 색(tint)은 도색을 만들 때 더한다 |
| `planters` | furniture_id, crop, planted_at, watered_at |
| `discoveries` | character_id, kind, ref_id, first_at |
| `item_ledger` | op_id + line PK, character_id(부탁한 사람), owner_kind, owner_id, item_id, delta, reason, at. 주인까지 적어 가방과 창고를 따로 대조한다 |
| `reports`, `blocks` | 신고, 차단 |

표는 그것을 쓰는 기능을 만들 때 더한다. 토큰과 복구 코드는 해시만 저장한다. 복구하면 토큰만 새로 나오고(옛 기기는 끊긴다) 복구 코드는 그대로다: 바꾸면 응답을 받지 못한 사람이 계정을 잃는다. 아이템 변화는 반드시 `item_ledger`와 한 트랜잭션이며, 봇 시험 끝에 **장부 합계 = 보유량 + 배치된 가구**를 대조한다.

## 7. 규모 확장 (지금은 만들지 않음)

1. 프로세스 여러 개 + `@colyseus/redis-presence`, `redis-driver`. 방 배치는 매치메이커가 처리
2. 방 프로세스와 HTTP/인증 분리, 임대가 DB에 있으므로 이동 절차는 그대로
3. 리전 분리

지금 지킬 조건: 방 사이 전역 변수 공유 금지, 정원과 주소는 설정값, 일행 상태는 `services/session`을 통해서만 접근. 일행은 메모리에만 있어 서버가 다시 켜지면 흩어지고, 끊긴 지 5분이 지난 사람은 빠진다.

## 8. 위험

| 위험 | 대응 |
|---|---|
| 돌아가지만 예쁘지 않다 | M1을 아트 전용으로 두고 사용자 승인 전에는 M2로 가지 않는다 |
| 맵이 상자처럼 보인다 | 실루엣 부품 키트를 먼저 만들고, 이름난 장소부터 손으로 맞춘다 |
| 반사가 장면을 두 번 그린다 | 전용 레이어, 절반 해상도, 품질 단계 |
| WebGPU 브라우저별 차이 | 기준 장면을 WebGPU와 WebGL2 양쪽에서 캡처 |
| 라이브러리 API가 기억과 다르다 | 설치된 타입 정의 확인을 규칙으로 |
| 접속 시 외형 40개 굽기 지연 | 가까운 순서로 굽기, 캐시, 공용 실루엣 |
