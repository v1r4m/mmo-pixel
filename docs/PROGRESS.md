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
- Colyseus 0.18: `defineInput`, `setFixedTimestep`, `allowRewindState` 내장. 스키마는 `schema()`와 `t.*`

---

## 2026-12-28 M0-1 완료
- 워크스페이스 5개(`apps/client`, `apps/server`, `packages/shared`, `packages/content`, `tools`), TypeScript 7.1.2, Biome, Vitest, Vite
- 확인: 새 클론에서 `pnpm i --frozen-lockfile && pnpm check` 성공, 클라이언트 빌드 성공. `shared`에서 DOM을 쓰면 타입 검사가 실패함
- 패키지는 빌드 없이 TS 소스를 직접 내보낸다. 상대 import에는 `.ts` 확장자를 붙인다. `enum`은 못 쓴다(`erasableSyntaxOnly`)
- `bake`, `shot`, `bots`, `db:migrate` 명령은 해당 작업에서 추가한다. `docs`와 `vendor`는 Biome 검사에서 제외

## 2026-12-28 설계 완료
- 설계 문서와 렌더링 실증 완료. 다음 작업은 M0-1
