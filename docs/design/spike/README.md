# 실증 코드

버리는 코드다. 게임 코드에 복사하지 말고 접근법만 참고한다.

- `bake.mjs`: pixelcore로 텍스처와 인물 시트 굽기 (`./engine`에 pixelcore의 `assets/engine`이 있어야 한다)
- `scene.html`: Three.js r188 장면. `?lo`는 저해상도 방식, `?gl`은 WebGL2 강제
- `shot.mjs`: 헤드리스 Chrome 캡처. 예: `node shot.mjs hd=A lo=B`

실행: 빈 폴더에 세 파일과 `engine/`, `out/`을 두고 `npm i three@0.188.0` 후 `node bake.mjs && node shot.mjs hd=A lo=B`
