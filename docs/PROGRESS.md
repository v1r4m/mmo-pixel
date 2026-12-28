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
