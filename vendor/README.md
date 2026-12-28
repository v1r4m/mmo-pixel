# vendor

외부 소스를 원본 그대로 둔다. **고치지 않는다.** 바뀌면 `tools/test/vendor.test.ts`가 실패한다.

| 폴더 | 원본 | 커밋 | 라이선스 |
|---|---|---|---|
| `pixelcore` | https://github.com/xikhar/pixelcore (v0.4.0, `skills/pixelcore`) | `d136d716ee02b6f2df9df9ccdcaea386108ba0e3` | MIT |

`assets/gallery`, `assets/pages`, `assets/starter`, `assets/examples`는 가져오지 않았다. 그래서 `new-project.mjs`와 `selftest.mjs`는 여기서 쓰지 않는다.

갱신할 때는 새 커밋에서 같은 폴더를 다시 복사하고, `vendor/pixelcore`에서 파일별 `shasum -a 256`을 경로순으로 뽑아 `pixelcore.sha256`을 다시 만든다.
