---
name: verify-tasker
description: Tasker 앱을 화면에 띄우지 않고 켜서 실제 키보드·마우스·한글 조합 입력을 보내고, 화면과 저장된 데이터로 확인한 증거를 남긴다. 화면(src/renderer)이나 메인 프로세스의 동작을 바꾼 뒤 사용자가 보는 동작을 확인할 때, 결함을 고친 변경을 증명할 때, 앱을 띄우거나(run) 찍을 때(screenshot) 쓴다.
---

# verify-tasker

`driver.mjs`를 한 번 실행하면 여정 하나를 돈다. 빌드한 앱(`out/`)을 표본 데이터의 사본으로 켜고, 단계대로 입력을 보낸 뒤 앱을 끈다. 창은 화면에 보이지 않고(`TASKER_HIDDEN=1`, `docs/design/modules.md` 5장), 메뉴 막대 아이콘도 만들지 않는다. 실제 데이터 폴더(`~/Library/Application Support/Tasker`)는 건드리지 않는다.

무엇을 확인할지는 [features/README.md](features/README.md)의 기능 파일에 있다. 기능마다 사용자의 동작, 명령, 보여야 할 결과, 함정이 있다.

## 순서

1. **빌드한다.** `pnpm build`. 드라이버는 `src`가 마지막 빌드보다 새로우면 멈춘다.
2. **기능을 고른다.** [features/README.md](features/README.md)를 읽고, 바꾼 코드가 닿는 기능 파일을 연다.
3. **움직인다.** 기능 파일의 명령을 그대로 실행한다. 찍은 PNG는 모두 Read로 열어 본다.
4. **보고한다.** 아래 "증거"의 기준을 채웠는지 본다.

앱은 여정이 끝나면 드라이버가 끈다. 따로 끌 것은 없다. Electron 한 벌이 여정마다 몇 초 돈다. 드라이버를 겹쳐 돌리지 않는다.

## 명령

```bash
node .claude/skills/verify-tasker/driver.mjs <증거 폴더> [단계 ...]
```

증거 폴더는 `out/verify/<기능>/<여정>`으로 쓴다(`out/`은 git이 무시한다). 실행할 때마다 폴더를 비우고 새로 만든다.

| 환경 변수     | 하는 일                                                                                        |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `SEED`        | 표본 데이터(기본 `scripts/capture/seed.json`). 타임라인은 `scripts/capture/seed-timeline.json` |
| `STATE`       | 첫 화면 상태(JSON). 예: `'{"view":"timeline"}'`, `'{"view":"calendar"}'`                       |
| `THEME`       | `dark` 또는 `light`                                                                            |
| `LOGIN_ITEM`  | 자동 실행 흉내에서 OS가 돌려줄 상태(`TASKER_LOGIN_ITEM`)                                       |
| `FILE_DIALOG` | 맥 저장·열기 창 대신 고른 것으로 볼 경로(`TASKER_FILE_DIALOG`)                                 |

## 단계

단계는 `이름:인자` 하나가 셸 인자 하나다. 인자에 공백이나 따옴표가 있으면 작은따옴표로 감싼다.

| 단계                                                | 하는 일                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `see:<글자>`                                        | 화면 글자에 나타날 때까지 기다린다(10초)                                              |
| `not-see:<글자>`                                    | 지금 화면 글자에 없어야 한다                                                          |
| `wait-for:<JS 식>`                                  | 식이 참이 될 때까지 기다린다                                                          |
| `check:<JS 식>`                                     | 지금 참이어야 한다                                                                    |
| `eval:<JS 식>`                                      | 값을 기록만 한다                                                                      |
| `data:<JS 식>`                                      | 저장된 `data.json`을 `d`로 받아 참이 될 때까지 기다린다(300ms 묶음 저장)              |
| `click:<CSS 선택자>` · `click-text:<글자>`          | 요소의 가운데를 실제 마우스로 누른다. 덮였거나 꺼져 있으면 실패한다                   |
| `hover:<CSS 선택자>` · `hover-text:<글자>`          | 마우스를 요소의 가운데로 옮긴다                                                       |
| `click-at:x,y` · `move-by:dx,dy` · `drag:dx,dy`     | 좌표로 누르기, 지금 자리에서 옮기기, 지금 자리에서 눌러 끌기                          |
| `mouse-down:left` · `mouse-up:left` · `wheel:dx,dy` | 누른 채 여러 단계로 옮길 때, 스크롤                                                   |
| `type:<글자>`                                       | 글자를 넣는다(조합을 마친 글자, 조합 중이면 그 조합을 이 글자로 끝낸다)               |
| `compose:<글자>`                                    | 한글 조합 중인 글자를 둔다(조합을 끝내지 않음)                                        |
| `key:<키>`                                          | `Enter`, `Escape`, `Tab`, `Shift+Tab`, `Meta+KeyZ`, `Meta+Shift+KeyZ`, `ArrowDown` 등 |
| `shot:<이름>`                                       | 증거 폴더에 `<이름>.png`를 찍는다                                                     |

`click-text`와 `hover-text`는 보이는 요소 가운데 글자가 정확히 같은 가장 안쪽 요소를 고른다.

## 증거

증거 폴더에는 `run.log`(단계마다 결과, 앱 로그 `[app]`, 화면 콘솔 `[console.*]`, 화면 오류 `[page-error]`), 찍은 PNG, 여정이 끝난 뒤의 `data/data.json`이 남는다. 화면에서 처리되지 않은 오류나 `console.error`가 있으면 단계가 모두 통과해도 실패로 끝난다.

보고하기 전에 다음을 채운다.

- 바꾼 코드가 닿는 기능 파일의 여정을 모두 적힌 그대로 돌렸고, 모두 통과했다.
- 찍은 PNG를 모두 열어 보았다. 화면 글자 확인만으로 끝내지 않는다.
- 결함을 고친 변경이면, 고치기 전 코드로 같은 여정이 실패하는 것도 보였다. 고친 파일만 `git show <고치기 전 커밋>:<파일> > <파일>`로 잠시 되돌려 `pnpm build` 후 돌리고, `git checkout -- <파일>`과 `pnpm build`로 꼭 되돌린다. 그 파일에 커밋하지 않은 변경이 있으면 되돌리지 않는다.
- 여정이 실패하면 결함인지, 동작을 일부러 바꿔 기능 파일이 낡은 것인지 가린다. 결함이면 사용자에게 알리고, 기능 파일이 낡았으면 함께 고친다.

## 닿지 않는 것

드라이버는 화면(renderer)에만 입력을 보낸다. 다음은 이 방법으로 확인할 수 없다.

- **앱 메뉴(파일 > 내보내기·가져오기 등)와 메뉴 단축키만 있는 동작:** `scripts/capture/shot.sh`의 `TASKER_MENU`로 누르고 찍는다(`docs/design/modules.md` 5장). ⌘Z·⇧⌘Z는 화면이 먼저 받으므로 `key:`로 된다.
- **메뉴 막대 아이콘, Dock, 창 닫기·다시 열기, 맥 저장·열기 창, OS 로그인 항목 등록:** 사람이 설치본에서 확인한다(`.scratch/<버전>/human-review.md`).

## 함정

- **오늘 날짜는 실제 시계다.** 표본 데이터의 D-n과 "밀린 할 일"은 날마다 바뀐다. 날짜를 확인할 때는 표본에 적힌 날짜를 쓰고, "오늘"에 기대는 글자는 쓰지 않는다.
- **조합 중 Enter.** 실제 macOS는 조합 중 Enter에서 `keydown`(isComposing) → `compositionend` 순서로 보낸다. 드라이버로는 `compose:` → `key:Enter` → `type:`(조합을 끝냄) 순서로 흉내 낸다. 화면은 조합이 시작된 뒤의 Enter를 조합이 끝날 때까지 기다리므로(`quickAddEnter.ts`) 같은 길을 탄다.
- **포커스.** 숨긴 창은 실제로 포커스를 받지 못하므로 드라이버가 포커스를 흉내 낸다(DevTools `Emulation.setFocusEmulationEnabled`). 마우스로 누른 포커스와 키보드 포커스(`:focus-visible`)는 실제처럼 갈린다.
