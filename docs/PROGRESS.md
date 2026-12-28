# PROGRESS

지속 모드의 기억. 새 기록을 맨 위에 추가한다. 형식:

```text
## YYYY-MM-DD <작업 ID> <완료|진행 중|막힘>
- 한 일 / 확인 결과(수치, 캡처 경로, 아트 점수)
- 다음 차례가 알아야 할 것
```

## 라이브러리 메모
(실제 타입 정의에서 확인한, 기억과 다른 API를 여기에 모은다)

- three r188: `PostProcessing`은 `RenderPipeline`을 상속한 옛 이름. `reflector`는 `three/tsl`, `bloom`·`dof`는 `three/addons/tsl/display/`
- three r188 GPU 시간: `trackTimestamp`와 `resolveTimestampsAsync`는 제거됨. `GPUTimer`(`begin()` / `await end()`)를 쓴다
- three r188 `renderer.info.render`: 그리기 횟수는 `drawCalls`(`calls`는 누적). 매 화면 갱신 때 0이 되므로 그린 직후에 읽는다
- Colyseus 0.18: `defineInput`, `setFixedTimestep`, `allowRewindState` 내장. 스키마는 `schema()`와 `t.*`

---

## 2026-12-28 M1-3 완료
- `kit/hangul.ts`(글꼴 없이 획으로 만든 한글, 겹받침 제외), `kit/neon.ts`(`neonSign`: 관·번짐·판, 깜빡이는 묶음은 `sign/<id>-1`… 층), `signs/street.bake.ts`(10종), 클라이언트 `world/neon.ts`(`createSign(id, seed, ambient)`, `SIGNS` 표, 깜빡임 함수), 장면 `signs-night`, `signs-night-later`
- **독립 채점 8 → 9 → 10 / 12, 0점 없음.** 시선과 깊이는 견본에 해당하지 않아 빼고 13/16을 환산한 9.75를 통과선으로 썼다. 3차 채점자는 "비율로는 겨우 넘지만 16점 만점의 통과 판정은 내릴 수 없다"고 적었다. 채점 지시문은 문서 기준만 썼다(M1-1에 덧붙였던 문장은 뺐으므로 점수를 서로 비교하지 말 것)
- 캡처는 `docs/art/approved/`에 두었다. 최종 승인은 M1 게이트에서 사용자가 한다
- 배운 것: 간판 판은 점광원을 받지 않게 한다(`material.lightsNode`에 하늘빛·달빛만). 받으면 꺼진 글자 자리가 가장 밝아진다. 새 전역 조명을 더하면 `ambient`에도 넣어야 한다
- 깜빡임은 `Stage.update(t)`의 t로만 정해진다. 묶음마다 1초 3번 이하를 테스트로 지킨다
- 확인: 테스트 86개, 두 백엔드 콘솔 오류 없음, WebGPU는 두 번 찍어 동일. GPU 중앙값 5.4ms, 그리기 173회(1080p, WebGPU, 점광원 12개)
- 확인하지 않음: 카메라 이동 중 간판의 자글거림, 지어낸 상호가 실제 가게와 겹치는지
- 넘길 것: M1-5 — 오른쪽 벽에서 청록 빛 셋이 뭉침, 다방·별전파사 둘레의 자기 색 빛이 약함 / M1-7 — 관 중심을 더 희게, 블룸 / M1-11 — '물'과 '그' 간격, '세번째달' 획, '열림'이 주황 창에 묻힘, 간판 부품 묶어 그리기
- 다음은 M1-4(인물 굽기). M1-2는 M1-1 재질에 대한 사용자의 답을 기다린다

## 2026-12-28 M1-1 막힘 (아트 게이트 5회 미통과)
- 만든 것: `tools/bake/ramps.ts`(모든 램프), `kit/tile.ts`(크기로 감기는 무늬), `textures/street.bake.ts`(재질 12종 + 차선 도장), 견본 장면 `materials-night`, `materials-day`
- **독립 채점(매번 새 에이전트): 6 → 6 → 7 → 7 → 6 / 12.** 0점 없음. 시선과 깊이는 견본에 해당하지 않아 뺐고, 13/16을 환산한 통과선은 약 10/12
- 채점 지시문에 "2점은 흠잡을 데 없을 때만"을 내가 덧붙였다. 02 §9에는 없는 문장이라 문서보다 엄격했을 수 있다. 점수를 올리려고 도중에 바꾸지는 않았다
- 5회차에 남은 문제: ① 젖은 도로의 비친 빛이 텍셀마다 튀어 비늘처럼 보임 ② 켜진 유리가 라이트박스 같고 천막에 처짐이 없음 ③ 청록 등이 벽돌의 붉은색을 덮음, 빛 감쇠가 매끈해 도트와 따로 놂
- 채점자끼리 어긋난 것: 아스팔트 골재(2차 "줄여라", 4차 "넣어라"), 유리 사선 반사(2차 "규칙 위반", 4·5차 "넣어라"). 사선 반사는 알베도에 넣지 않는다
- 반사(M1-6), 빛(M1-5), 실루엣(M1-2)이 들어온 뒤 다시 채점하는 안을 사용자에게 물었다. **답이 오기 전에는 `[x]`로 바꾸지 말 것**
- 확인된 것: 테스트 74개 통과. 텍셀 검사 20개 조합 통과. 콘솔 오류 없음. 견본 밤 장면 GPU 중앙값 3.6ms(1080p, WebGPU, 이 컴퓨터)
- 바닥 자글거림(1텍셀 이동 후 남는 차이): 같은 무늬로 비교해 Nearest → 새 샘플링이 차도 0.191 → 0.108, 보도 0.146 → 0.119. 그 뒤 무늬를 바꾼 최종본은 0.098, 0.122(최종본의 Nearest 비교는 하지 않음)
- 경계 이음: 무늬 함수의 감김은 테스트로, 아스팔트·벽돌·나무의 좌우 경계는 일부러 끊은 그림과 비교해 검사. **줄눈이 강한 나머지 재질의 끊김은 자동으로 잡지 못한다**(초기 견본을 눈으로만 확인)
- 쓰는 법: 구운 텍스처는 `bakedMaterial(await loadBakedMaps(id))` + `geometry.ts`의 `plane`/`box`(uv가 미터 단위). pixelcore `patternOf`는 위치 난수가 감기지 않아 반복 재질에 쓰지 않는다
- 다음은 재질에 기대지 않는 **M1-3**. M1-2는 이 재질을 쓰므로 답을 기다린다

## 2026-12-28 M0-6 완료 (M0 끝)
- `tools/check/boundaries.ts`: 의존 방향 검사. `pnpm check`의 테스트로 돈다. 새 외부 패키지를 `shared`나 `content`에 넣으려면 여기 목록에 추가해야 한다
- `.github/workflows/check.yml`: main push와 PR에서 설치, `check`, `bake`, 클라이언트 빌드
- 확인: 일부러 어긴 import가 파일·줄 번호와 함께 실패. 워크플로는 actionlint 통과, 같은 단계를 리눅스 컨테이너(node 22, 새 클론)에서 실행해 성공
- **GitHub에서 실제로 돌려 보지는 않았다**(push 금지). 첫 push 후 결과를 볼 것
- 화면 캡처(`shot`, `check:texel`)는 GPU가 필요해 CI에 넣지 않았다. 로컬에서 돌린다
- 다음은 M1-1. 시작 전에 02 전체와 아래 M0-3·M0-4의 "M1-1 주의"를 읽을 것

## 2026-12-28 M0-5 완료
- `pnpm shot <id|all> [--view final,albedo,normal,light] [--size 1920x1080] [--webgl2] [--measure 120] [--twice]`. 결과는 `shots/`. 기준 장면 목록은 `tools/shot/scenes.ts`
- 확인: 견본 장면 2개 × 보기 4종 × 두 백엔드를 각각 2회 캡처해 다른 픽셀 0. 콘솔 오류·경고가 있으면 실패함(three 중복 로드 경고로 실제 확인)
- 장면은 `scenes/index.ts`에 등록한다. 그림은 `Params`(장면, 시드, 시각, 날씨, 멈춘 순간)만으로 정해져야 한다
- 움직임은 `engine/clock.ts`의 `clock`이나 `Stage.update(t)`만 쓴다. TSL `time`은 Biome이 막는다. 난수는 `shared`의 `createRng`
- `light` 보기 = (출력 − 발광) ÷ 알베도. 안개가 들어오면(M1-5) 안개색이 섞이므로 그때 분리할 것
- 날씨 값은 전달만 되고 아직 화면에 영향이 없다(M1-8)
- 참고 측정(견본 장면, 1080p, 이 컴퓨터): GPU 중앙값 WebGPU 1.5ms, WebGL2 2.0ms. 측정은 다른 작업과 동시에 돌리지 말 것
- 승인본과의 회귀 비교는 아직 없다. 첫 승인본이 생기는 M1-11에서 추가

## 2026-12-28 M0-4 완료
- `apps/client/src/engine/`: `renderer`(WebGPU, WebGL2 폴백, `?webgl2`로 강제), `lens`(순수 계산), `camera`, `textures`. `pnpm dev`에서 WASD로 이동
- 확인: `pnpm check:texel`이 실제 Chrome 화면과 원본 텍스처를 픽셀 단위로 대조. 720p·1080p·1440p·홀수 창·dpr 2 × 초점 2곳 × 두 백엔드 = 20개 모두 다른 픽셀 0
- 두 백엔드를 동시에 돌리면 빠르다: `node tools/shot/texel-check.ts webgpu`와 `webgl2`
- **설계 변경**: 카메라를 숙이지 않고 시프트 렌즈를 쓴다(02 §2). 방위를 ±8도 돌리는 안은 정수 텍셀을 깨므로 뺐다
- **M1 구도 주의**: 내려보는 각 20도에 화각 28도면 지평선이 화면 위로 벗어나 하늘이 보이지 않는다. 원경 도시와 하늘을 보이려면 이름난 장소에서 각을 약 12도로 낮추고 초점을 화면 아래쪽에 둔다. `lens.ts`의 `PITCH_DEG`를 인자로 바꿔야 한다(M1-8, M1-11)
- 정수 텍셀은 초점 평면에서만 성립한다. 앞뒤로 떨어진 물체는 배율이 연속으로 변한다
- **M1-1 주의**: 바닥은 세로로 약 0.36배 눌려 보여, 가까운 바닥에서 Nearest 확대가 모아레를 만들고 밉맵 경계가 호 모양으로 드러난다(1텍셀 바둑판이라 가장 나쁜 경우). 바닥 재질은 이동 중 자글거림을 확인하고, 텍셀 경계만 부드럽게 하는 샘플링(TSL)과 비등방 필터를 시험할 것
- `tools/shot/browser.ts`가 헤드리스 Chrome과 개발 서버를 띄운다. 개발자 도구로 dpr을 흉내 내면 `devicePixelContentBoxSize`가 틀리게 온다(실제 화면은 정상, 코드에서 방어함)

## 2026-12-28 M0-3 완료
- `tools/bake/kit`과 `pnpm bake`. 에셋은 `tools/bake/**/*.bake.ts`에서 `defineAsset`으로 정의하면 자동으로 구워진다. 결과는 `assets/baked/<id>_{a,n,e}.png`
- 확인: 별도 프로세스에서 두 번 구워 바이트 동일. 철판 이음매 노멀이 생기고 방향이 맞음(테스트 + 확대 이미지로 확인)
- 해시 캐시는 에셋 파일과 그 파일이 상대 경로로 import하는 소스까지 본다. 산출물이 손상되면 다시 굽는다
- pixelcore 호출은 `kit/pixelcore.ts` 한 곳으로만 들어간다. 새 호출을 쓸 때 거기에 타입을 추가할 것
- 이음매 세기는 `maps.relief`(기본 0.25). 실제 조명에서 본 값이 아니므로 M1-1에서 맞출 것
- **M1-1 주의**: `maps.wrap`은 노멀만 이어 준다. pixelcore 무늬 자체가 반복 경계에서 이어지는지는 확인하지 않았다
- `test/grid`(1텍셀 바둑판, 1m마다 분홍 선)는 M0-4의 텍셀 배율 확인용
- TS를 Node로 직접 실행하므로 Node 22.18 이상 필요

## 2026-12-28 M0-2 완료
- `vendor/pixelcore`에 기준 커밋을 복사(339개, 10MB, LICENSE 포함). 해시 목록은 `vendor/pixelcore.sha256`, 출처와 갱신법은 `vendor/README.md`
- 확인: Node에서 엔진 import와 칠하기 성공. 파일 수정·추가·삭제 모두 테스트 실패로 잡힘
- 엔진 진입점은 `vendor/pixelcore/assets/engine/pixelcore.js`, 몸체는 `body.js`와 `body/*.js`. JS라 타입이 없으므로 경로를 변수로 둔 동적 import를 쓴다. M0-3에서 타입을 붙인 입구 하나로 모을 것
- 호출 설명서: `node vendor/pixelcore/scripts/ref.mjs api <호출> [--all]`

## 2026-12-28 M0-1 완료
- 워크스페이스 5개(`apps/client`, `apps/server`, `packages/shared`, `packages/content`, `tools`), TypeScript 7.1.2, Biome, Vitest, Vite
- 확인: 새 클론에서 `pnpm i --frozen-lockfile && pnpm check` 성공, 클라이언트 빌드 성공. `shared`에서 DOM을 쓰면 타입 검사가 실패함
- 패키지는 빌드 없이 TS 소스를 직접 내보낸다. 상대 import에는 `.ts` 확장자를 붙인다. `enum`은 못 쓴다(`erasableSyntaxOnly`)
- `bake`, `shot`, `bots`, `db:migrate` 명령은 해당 작업에서 추가한다. `docs`와 `vendor`는 Biome 검사에서 제외

## 2026-12-28 설계 완료
- 설계 문서와 렌더링 실증 완료. 다음 작업은 M0-1
