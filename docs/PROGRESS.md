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

## 2026-12-28 설계 완료
- 설계 문서와 렌더링 실증 완료. 다음 작업은 M0-1
