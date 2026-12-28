# rainpunk (저장소 mmo-pixel, 코드네임 caravan)

포스트 아포칼립스 사이버펑크, 캠핑카가 집인 픽셀아트 MMORPG. 핵심은 **아름다운 픽셀아트**, 원칙은 **숙제 없음**.

- 설계: `docs/design/00-overview.md`부터. 할 일: `docs/ROADMAP.md`. 현재 상태: `docs/PROGRESS.md`. 지속 모드 규칙: `docs/LOOP.md`
- 화면에 보이는 것을 바꾸기 전에 `docs/design/02-art-bible.md`를 읽고, 바꾼 뒤에는 캡처해서 직접 본다

## 규칙

- 횡스크롤 금지. 3D 공간, 고정 방위 3/4 시점, 평면 자유 이동
- 32텍셀 = 1m. 알베도에 빛을 그려 넣지 않는다
- 일일 퀘스트, 행동력, 기간 한정, 유지비, 내구도를 만들지 않는다
- 서버가 판정한다. 아이템 변경은 장부와 같은 트랜잭션, `opId` 필수
- three r188(WebGPU/TSL)과 Colyseus 0.18은 기억으로 쓰지 말고 `node_modules`의 타입 정의를 확인한다
- `vendor/pixelcore`는 고치지 않는다
- 외부 게임의 에셋, 인물, 상호를 베끼지 않는다
