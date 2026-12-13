# macOS 메뉴 막대 아이콘·로그인 자동 실행 조사 (v3 후보)

- 조사일: 2026-12-11
- 대상: Electron 45.6.2(`node_modules/electron/package.json`), macOS 26.6(이 Mac, `sw_vers`), `/Applications/Tasker.app`(ad-hoc 서명)
- 근거: electron/electron 저장소 `v45.6.2` 태그의 문서·소스·테스트, Electron 이슈·PR, Apple 개발자 문서·HIG·지원 문서, Apple 개발자 포럼의 Apple 직원 답변, 이 레포 코드. 각 주장 뒤 `[번호]`는 맨 아래 참고 자료 번호다.
- 한계: GUI 앱을 띄우지 않았고, **시스템 설정을 바꾸는 실험(로그인 항목 등록, 메뉴 막대 허용 변경)은 하지 않았다.** 그런 실험은 6장 "그릴링 뒤 실측할 것"에 적었다. 소스를 읽고 추론한 내용은 "(소스 해석)", 근거가 간접적인 추측은 "(추론)", 제안은 "(설계 제안)"으로 표시했다.

## 0. 이름부터 가르기: "메뉴 막대"가 두 가지다

- 지금 레포에서 "메뉴 막대"는 **화면 맨 위 앱 메뉴**(Tasker·파일·편집·보기·윈도우)를 뜻한다. spec-v2 58번 사용자 이야기("메뉴 막대의 '편집'"), `docs/design/modules.md` 3장 `onEdit`이 그 예다.
- v3 후보 "메뉴 막대"는 **메뉴 막대 오른쪽에 붙는 앱 아이콘**이다. Apple 용어는 menu bar extra(AppKit 클래스는 `NSStatusItem`)이고 [5] [4-n], Electron에서는 `Tray`다 [1-h].
- 이 문서에서는 v3 후보를 **"메뉴 막대 아이콘"**이라 부른다. 그릴링에서 `GLOSSARY.md`에 이름을 정해 두는 편이 좋다(설계 제안).

## 요약

1. **메뉴 막대 아이콘 자체에는 서명 조건이 없다.** Electron `Tray`는 `NSStatusBar`에 `NSStatusItem`을 하나 추가할 뿐이다 [2-a]. Apple 문서와 Electron의 "서명이 필요한 macOS API" 목록 어디에도 서명·권한 조건이 없다 [4-n] [4-o] [1-m]. ad-hoc 서명인 Tasker에서도 될 것으로 본다. 다만 아직 실측하지 않았다.
2. **메뉴로 할 수 있는 것과 없는 것.** 오늘 할 일을 체크박스 메뉴 항목으로 보여 주고 체크하는 것은 메뉴로 된다 [1-j]. 그러나 메뉴 항목에는 입력칸 종류가 없어서 **빠른 추가 입력은 창이 있어야 한다** [1-j]. Apple HIG는 메뉴를 기본으로 권하고, 메뉴로 하기에 너무 복잡할 때만 팝오버를 쓰라고 한다 [5].
3. **보안 경계.** 메뉴만 쓰면 새 웹 화면이 생기지 않으므로 경계는 그대로다. 팝오버 창은 "새 창은 만들지 않는다"는 규칙을 바꿔야 한다. 게다가 화면 두 개가 각자 전체 데이터를 저장하게 되어 서로 덮어쓴다(소스 해석, 1.6). 빠른 추가는 **팝오버 대신 기존 창을 띄워 ⌘N 빠른 추가를 여는 방법**이 있다. 설정 화면(⌘,)과 같은 방식이라 경계를 바꾸지 않는다.
4. **창을 닫아도 앱이 남는 것**은 `window-all-closed`에서 `app.quit()`을 빼면 된다 [1-a] [1-h]. 그러나 v1 결정("창 닫으면 종료")을 바꾸는 일이다. 또 지금은 화면(렌더러)이 데이터의 주인이므로, 창 없이 메뉴에서 체크하려면 메인 프로세스가 데이터를 들고 있어야 한다(2장).
5. **로그인 자동 실행.** Electron 45의 `app.setLoginItemSettings`는 macOS에서 `SMAppService.mainApp`만 쓴다 [2-b] [2-c]. **ad-hoc 서명에서 되는지는 1차 자료로 결론 낼 수 없었다.**
   - Electron 문서는 "서명과 공증이 없으면 조용히 실패할 수 있다"고만 쓴다 [1-e] [1-m].
   - Electron CI는 Apple이 발급하지 않은 자체 서명 인증서로 서명한 앱(공증 없음)에서 등록 직후 상태가 `enabled`이기를 기대하는 테스트를 돌린다 [2-h] [2-i]. 그러니 유료 ID와 공증까지는 필요 없을 가능성이 크다.
   - ad-hoc 서명은 그 빌드에만 묶여서 macOS가 빌드가 바뀌어도 같은 앱인지 알아보지 못한다(Apple TN3127) [4-q]. 알림에서 막힌 것과 같은 종류의 문제가 생길 수 있다(추론).
   - 등록이 실패해도 JS에는 아무 오류가 오지 않는다. 호출한 뒤 `getLoginItemSettings().status`를 읽어 확인해야 한다 [2-b] [2-c].
6. **대안.** 사용자가 시스템 설정 > 일반 > 로그인 항목 및 확장 프로그램의 "로그인 시 열기"에 Tasker를 직접 추가할 수 있다 [6-c]. 이 경로는 문서에 서명 조건이 없다. 대신 앱 안 설정이 이 상태를 보여 주지 못할 수 있다(추론).
7. 덤: Dock 아이콘 배지(`app.dock.setBadge`)는 알림 권한이 있어야 된다고 문서에 적혀 있다 [1-f]. ad-hoc에서는 알림 권한이 거절됐으므로(v2 실측) 배지도 안 될 가능성이 크다(추론). 메뉴 막대 아이콘 옆 글자(`tray.setTitle`)에는 이런 조건이 없다 [1-g].

---

## 1. 메뉴 막대 아이콘 (`Tray`)

### 1.1 만드는 법과 서명

- Electron 소스: `Tray`를 만들면 `[[NSStatusBar systemStatusBar] statusItemWithLength:NSVariableStatusItemLength]`로 상태 항목을 하나 만들고, 그 버튼에 자기 뷰를 붙인다 [2-a].
- Apple: `NSStatusItem`은 "An individual element displayed in the system menu bar"이고, `NSStatusBar`의 메서드로 만들면 "automatically adds them to the menu bar"다 [4-n]. 문서 어디에도 entitlement·권한·서명 조건은 없다 [4-n] [4-o].
- Electron 코드서명 튜토리얼의 "macOS APIs that require code signing" 목록은 `safeStorage`, `app.setLoginItemSettings()`, `cookieEncryption` 퓨즈, `autoUpdater` 네 가지뿐이다. `Tray`와 `Menu`는 없다 [1-m].
- 정리: 문서상으로 메뉴 막대 아이콘은 ad-hoc 서명과 상관이 없다. 다만 조건이 "없다"는 것은 실측으로만 확인할 수 있다(6장 A).
- 지킬 것:
  - `ready` 이벤트 뒤에 만든다. Tray 객체 참조를 전역에 둬야 가비지 컬렉션으로 사라지지 않는다 [1-h].
  - `new Tray(image, guid)`의 `guid`를 주면 다시 실행해도 아이콘이 같은 자리에 선다 [1-g]. 소스에서는 `NSStatusItem.autosaveName`으로 넘어간다 [2-a].

### 1.2 아이콘과 다크 모드: 템플릿 이미지

- macOS에서 Tray 아이콘은 템플릿 이미지여야 한다. 템플릿 이미지는 검정과 알파 채널만으로 그리고, 파일 이름이 `Template`으로 끝나야 한다(`xxxTemplate.png`, `xxxTemplate@2x.png`) [1-i] [1-g]. 크기는 16×16(72dpi)과 32×32@2x(144dpi)를 권한다 [1-g].
- Apple: 템플릿 이미지는 "only black and clear colors"로 그리며, 시스템이 색을 입혀 쓴다 [4-p]. HIG: 시스템이 검정 부분에 다른 색을 입혀 "looks good on both dark and light menu bars"가 되게 하고, 메뉴 막대 높이는 24pt다 [5].
- Electron 소스: `nativeImage.createFromPath`는 경로가 `*Template.*`나 `*Template@*x.*`에 맞으면 템플릿으로 표시한다 [2-f]. `image.setTemplateImage(true)`는 `NSImage`의 `setTemplate:`을 그대로 부른다 [2-f].
- 함정: Electron 문서는 번들러가 파일 이름을 바꾸거나 해시를 붙이지 않게 하라고 경고한다 [1-g]. Tasker의 main은 electron-vite가 묶으므로, 아이콘을 파일 이름 규칙에 기대기보다 이미지를 만든 뒤 `setTemplateImage(true)`를 부르는 편이 안전하다(설계 제안).

### 1.3 메뉴 막대에 늘 보인다는 보장은 없다

- Apple `NSStatusBar`: "status items are not guaranteed to be available at all times… always provide a user preference for hiding your application's status items" [4-o].
- HIG: 자리가 모자라면 시스템이 menu bar extra를 숨긴다. "Let people — not your app — decide whether to put your menu bar extra in the menu bar." Dock 메뉴처럼 다른 경로도 함께 두라고 권한다 [5].
- macOS 26 이후: 시스템 설정 > 메뉴 막대의 "Allow in the Menu Bar"에서 사용자가 앱별로 메뉴 막대 항목을 켜고 끈다("Some applications provide menu bar items for extra functionality.") [6-a]. 이 Mac은 26.6이다.
- Electron `Tray`에는 아이콘이 지금 보이는지 알려 주는 메서드나 이벤트가 문서에 없다 [1-g].
- 결론: 메뉴 막대 아이콘만으로 앱에 들어오게 만들면 안 된다. Dock 아이콘이나 앱을 다시 실행하는 경로가 늘 남아 있어야 한다(2.3).

### 1.4 클릭했을 때: 메뉴와 팝오버

**메뉴(`tray.setContextMenu(menu)`)**

- 소스: 메뉴에 항목이 있으면 왼쪽 클릭이 바로 그 메뉴를 연다. `click` 이벤트는 그래도 발생한다 [2-a]. 대신 `mouse-up` 이벤트는 오지 않는다 [1-g].
- `tray.popUpContextMenu(menu)`에 다른 메뉴를 넘기면 이번 한 번만 그 메뉴를 띄운다. 소스에서는 상태 항목의 메뉴를 잠시 바꿔 끼운 뒤 클릭을 흉내 낸다 [1-g] [2-a].
- 탑 레벨 항목에는 `enabled`·`visible` 속성이 듣지 않는다(macOS Tray) [1-h].

**팝오버(아이콘 아래에 작은 창)**

- Electron에는 팝오버 API가 따로 없다. 흔히 쓰는 방식은 아래 API를 조립하는 것이다(설계 제안):
  - Tray에 메뉴를 붙이지 않고, `click` 이벤트의 `bounds`(아이콘 위치)나 `tray.getBounds()`로 자리를 계산한다 [1-g].
  - `frame: false`, `show: false`인 `BrowserWindow`를 그 아래에 띄우고, `blur` 이벤트("Emitted when the window loses focus.")에서 숨긴다 [1-l].
  - `type: 'panel'`이면 전체 화면 앱 위에도 뜨고 모든 데스크톱(Space)에 보인다 [1-k].
- HIG: "Display a menu — not a popover — when people click your menu bar extra. Unless the app functionality you want to expose is too complex for a menu, avoid presenting it in a popover." [5]

### 1.5 메뉴만으로 되는 것

| 하고 싶은 것                       | 메뉴로?            | 근거·주의                                                                                                                                                                                                                                                                                              |
| ---------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 오늘 할 일을 줄마다 보여 주고 체크 | 된다               | 메뉴 항목 종류에 `checkbox`가 있고, `checked`와 `click`을 쓴다 [1-j]. `header`(macOS 14+)로 "지난 일"·"오늘"처럼 묶음 제목을, `sublabel`(macOS 14.4+)로 시각이나 소속 업무를 붙일 수 있다 [1-j]                                                                                                        |
| 여러 개를 연달아 체크              | 한 번에 하나       | macOS 메뉴는 항목을 고르면 닫힌다. 메뉴가 닫히지 않게 하는 `closeMenuOnClick` 옵션 PR은 아직 열려 있고, PR 본문에 따르면 macOS와 Tray 메뉴에는 효과가 없다 [3-f]                                                                                                                                       |
| 목록 갱신                          | 메뉴를 다시 만든다 | `enabled`·`visible`·`checked`는 바로 바꿀 수 있다고 문서에 적혀 있지만, `label`에는 그런 말이 없다 [1-j]. 데이터가 바뀔 때마다 `setContextMenu`를 다시 부르거나, 클릭할 때 새로 만들어 `popUpContextMenu(menu)`로 띄운다 [1-g]. Tray 메뉴가 열릴 때 `menu-will-show`도 발생한다(소스 해석) [2-g] [1-n] |
| 남은 개수 표시                     | 된다               | `tray.setTitle()`로 아이콘 옆에 글자를 쓴다 [1-g]. Dock 배지(`dock.setBadge`)는 알림 권한이 있어야 한다 [1-f]                                                                                                                                                                                          |
| 빠른 추가 입력                     | **안 된다**        | 메뉴 항목 종류는 `normal`·`separator`·`submenu`·`checkbox`·`radio`·`header`·`palette`뿐이고 입력칸이 없다 [1-j]                                                                                                                                                                                        |
| 창 열기·종료                       | 된다               | 일반 항목과 `role: 'quit'` [1-h]                                                                                                                                                                                                                                                                       |

### 1.6 보안 경계와의 관계

현재 경계(`docs/design/modules.md` 3장 "보안 경계", `src/main/security.ts`, `src/main/index.ts`):

- 창은 앱 화면(`isAppUrl`) 밖으로 이동하지 못한다(`will-navigate` 차단, `index.ts` 57–67행).
- 새 창은 만들지 않는다(`setWindowOpenHandler` → deny, 같은 곳).
- IPC는 보낸 쪽이 앱 화면일 때만 처리한다(`fromApp`, `index.ts` 30–40행).

세 가지 방식을 비교한다(코드에 비춘 소스 해석).

| 방식                                                      | 새 웹 화면 | 경계에 미치는 영향                                                                        | 데이터                                       |
| --------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------- | -------------------------------------------- |
| A. 메뉴만                                                 | 없음       | 그대로. 메뉴의 `click`은 메인 프로세스에서 돌고 IPC를 거치지 않는다                       | 메인이 데이터를 바꾸는 길이 새로 생긴다(2.4) |
| B. 팝오버 창                                              | 1개 추가   | "새 창은 만들지 않는다" 규칙을 바꿔야 한다. 아래 표 참고                                  | 화면 두 개가 각자 저장해 서로 덮어쓴다       |
| C. 메뉴 "빠른 추가…" → 기존 창을 띄우고 ⌘N 빠른 추가 열기 | 없음       | 그대로. `onOpenSettings`처럼 포커스된 창에 알리는 IPC 하나만 추가한다(`index.ts` 81–83행) | 화면이 그대로 주인                           |

B(팝오버)를 고를 때 코드에서 바뀌는 것:

- `setWindowOpenHandler`는 화면이 `window.open`으로 여는 창을 막는 장치다. 메인 프로세스가 `new BrowserWindow`로 직접 만드는 창은 이 장치에 걸리지 않는다. 그래서 "새 창 없음"은 코드가 아니라 설계 규칙이고, 팝오버를 만들려면 명세나 ADR로 이 규칙을 고쳐야 한다.
- `web-contents-created`에 걸어 둔 `will-navigate` 차단은 팝오버에도 자동으로 붙는다(`index.ts` 57행).
- `isAppUrl`은 `file:` 주소의 경로만 비교하고 쿼리는 보지 않는다(`security.ts` 22행). 그래서 팝오버가 같은 `index.html`에 `?view=quick-add` 같은 쿼리를 붙여 열면 IPC가 통과한다. 다른 HTML 파일을 열면 IPC가 거부된다. 어느 쪽이든 같은 preload를 쓰면 팝오버도 `load`·`save` 전체 권한을 갖는다.
- **데이터를 덮어쓰는 문제.** 화면은 시작할 때 한 번 `load`하고, 바뀔 때마다 **전체 스냅샷**을 `save`한다(`useTasker.ts` 46·56행, modules.md 3장). 화면이 두 개면 각자 다른 스냅샷을 들고 있다가 마지막에 저장한 쪽이 이긴다.
- 기존 코드의 가정이 깨진다:
  - `sendEdit`·`openSettings`는 `BrowserWindow.getFocusedWindow()`로 보낼 곳을 정한다(`index.ts` 72–83행). 팝오버에 포커스가 있으면 ⌘Z·⌘,가 팝오버로 간다.
  - `activate` 처리는 창이 0개일 때만 새 창을 만든다(`index.ts` 192–194행). 숨긴 팝오버도 창으로 세므로, 메인 창을 닫은 뒤 Dock 아이콘을 눌러도 메인 창이 다시 생기지 않는다.
  - `window-all-closed`는 모든 창이 닫혀야 발생한다 [1-a]. 숨겨 둔 팝오버가 있으면 이 이벤트가 오지 않는다.

## 2. 창을 닫아도 앱이 남는 동작

### 2.1 지금과 바꿀 것

- 지금: `app.on('window-all-closed', () => app.quit())`(`src/main/index.ts` 191행). spec-v2 "범위 밖"은 알림을 빼면서 "창을 닫으면 앱이 종료되는 v1 동작도 그대로 둔다"고 적었다.
- Electron: 이 이벤트를 구독하면 종료할지는 앱이 정한다. Cmd+Q나 `app.quit()`으로 끄면 이 이벤트 없이 끝난다 [1-a]. Tray 튜토리얼은 빈 리스너만 두면 창을 다 닫아도 앱과 아이콘이 남는다고 설명한다 [1-h].
- 종료 경로: Dock 아이콘을 숨기면 앱 메뉴의 "Tasker 종료"도 보이지 않으므로(2.2) 메뉴 막대 아이콘 메뉴에 "종료"(`role: 'quit'`)가 있어야 한다 [1-h].

### 2.2 Dock 아이콘을 어떻게 할지

| 방법                                                    | 동작                                              | 근거·주의                                                                                                                                                            |
| ------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dock 그대로(`regular`)                                  | 창이 없어도 Dock 아이콘과 앱 메뉴가 남는다        | 가장 적게 바뀐다                                                                                                                                                     |
| 창을 닫을 때 `app.dock.hide()`, 열 때 `app.dock.show()` | 창이 있을 때만 Dock 아이콘과 앱 메뉴가 보인다     | 소스: `TransformProcessType`로 UIElement와 Foreground 사이를 오간다 [2-c]. 알려진 문제: 앞선 호출 1초 안에 `hide()`를 부르면 효과가 없다 [1-f]                       |
| `app.setActivationPolicy('accessory')`                  | Dock 아이콘과 메뉴 막대(앱 메뉴)가 모두 없다      | `NSApp setActivationPolicy:`를 그대로 부른다 [2-e]. Apple: "doesn't appear in the Dock and doesn't have a menu bar", Info.plist `LSUIElement` = 1과 같다 [4-s] [1-c] |
| Info.plist `LSUIElement` = 1                            | 실행할 때부터 agent 앱이 된다. Dock 아이콘이 없다 | Apple [4-r]. electron-builder에서는 `mac.extendInfo`로 넣는다(설치본 `macOptions.d.ts`) [8]. Tasker의 앱 메뉴(편집 ⌘Z, 설정 ⌘,)가 화면에 나오지 않게 된다            |

- Tasker는 앱 메뉴에 기대는 기능이 있다(편집 메뉴의 실행 취소, "설정…" ⌘,, 오려두기·복사하기·붙여넣기 역할, `index.ts` 85–146행). `accessory`나 `LSUIElement`로 앱 메뉴가 사라졌을 때 이 단축키들이 계속 동작하는지는 확인하지 못했다(6장 D).

### 2.3 다시 여는 길

- `activate` 이벤트는 Dock 아이콘을 누를 때, 그리고 **이미 실행 중인 앱을 다시 실행할 때** 발생한다 [1-b]. 지금 코드는 이때 창이 없으면 새로 만든다(`index.ts` 192–194행).
- 그래서 Dock 아이콘을 숨기고 사용자가 메뉴 막대 아이콘까지 꺼도(1.3), Finder나 Spotlight에서 Tasker를 다시 실행하면 창이 열린다(소스 해석, 실측 필요).

### 2.4 창이 없을 때 데이터의 주인

- 지금은 화면이 주인이다. 시작할 때 `load`하고 실행 취소 이력(`UndoHistory`)을 들고 전체를 `save`한다(modules.md 4장, `useTasker.ts`). 메인 프로세스는 `load`·`save`를 중계할 뿐이다.
- 메뉴에서 체크하려면 둘 중 하나가 필요하다(설계 제안).
  - (가) **메인이 주인 노릇을 한다.** 창이 없을 때는 메인이 `persistence.load()` 결과에 도메인 `apply`를 적용하고 저장한다. 창이 있을 때는 체크를 화면에 IPC로 넘겨 화면이 `dispatch`하게 한다(실행 취소 이력에 남는다). 오늘 범위를 계산하는 질의(`shared/domain/queries.ts`)는 `today`와 공휴일 목록을 받는다. 그런데 공휴일 목록은 지금 `src/renderer/src/app/holidays.ts`에 있어서 `shared`로 옮겨야 한다.
  - (나) **창을 닫을 때 숨기기만 한다.** `close` 이벤트에서 `event.preventDefault()` 뒤 `win.hide()`를 부른다 [1-l]. 그러면 화면이 계속 유일한 주인이고, 메뉴의 체크는 늘 화면에 IPC로 보낸다. 대가는 두 가지다. 숨긴 렌더러가 메모리를 계속 쓴다. 그리고 `window-all-closed`가 오지 않으므로 종료는 `before-quit`에서 표시해 두고 처리해야 한다.
- 이 결정은 v2 알림 조사에서 미룬 "스케줄러를 메인에 둔다"와 같은 축이다(`macos-notifications.md` 3장).

## 3. 로그인할 때 자동 실행

### 3.1 Electron 45가 하는 일

- macOS 구현은 `SMAppService` 하나뿐이다. `SMAppService`는 PR #37244에서 들어왔고(이슈 #45672의 Electron 쪽 답변자는 Electron 29라고 설명한다) [3-a] [3-c], Electron 44(macOS 12 지원 종료)의 PR #52351에서 옛 API와 `openAsHidden`·`wasOpenedAsHidden`·`restoreState`가 지워졌다 [3-b] [1-d] [1-e]. Apple도 macOS 13부터는 옛 `SMLoginItemSetEnabled` 대신 `register()`를 쓰라고 한다 [4-i].
- `type`은 기본값이 `mainAppService`이고 `[SMAppService mainAppService]`로 이어진다 [1-e] [2-b]. 나머지 종류(`agentService`·`daemonService`·`loginItemService`)는 앱 번들 안에 plist나 도우미 앱이 따로 있어야 하므로 Tasker와는 관계가 없다 [1-e].
- **실패가 JS로 오지 않는다.**
  - `SetLoginItemEnabled`는 `registerAndReturnError`·`unregisterAndReturnError`의 결과를 돌려주지만, `Browser::SetLoginItemSettings`가 그 값을 버린다 [2-b] [2-c].
  - 오류는 `LOG(ERROR) << "Unable to set login item: " …`로만 남는다. 메시지 목록에는 `kSMErrorInvalidSignature` → "The app's code signature doesn't meet the requirements to perform the operation"도 있다 [2-b].
- `getLoginItemSettings()`(소스 해석):
  - `status`는 `SMAppService.status`를 `not-registered`·`enabled`·`requires-approval`·`not-found`로 옮긴 값이다 [2-b] [4-f].
  - `openAtLogin`은 `status === 'enabled'`일 때만 `true`다 [2-c]. 그래서 승인 대기(`requires-approval`)면 `false`가 된다.
- `wasOpenedAtLogin`: 실행이 끝날 때 현재 Apple Event가 `kAEOpenApplication`이고 `keyAELaunchedAsLogInItem` 값을 담고 있는지로 판단한다 [2-d].

### 3.2 Apple `SMAppService`

- macOS 13 이상이다 [4-a]. `mainApp`: "Use this `SMAppService` to configure the main app to launch at login." [4-b]
- `register()`: "Registers the service so it can begin launching subject to user approval." 메인 앱이면 "the application launches on subsequent logins"(지금 실행하는 것이 아니라 다음 로그인부터) [4-c].
- `requiresApproval`: "the user needs to take action in System Settings before the service is eligible to run." 사용자가 시스템 설정에서 허용을 거둬도 이 상태가 된다 [4-e].
- `unregister()`: 메인 앱이면 "it continues running, but becomes unregistered to prevent future launches at login" [4-d].
- `openSystemSettingsLoginItems()`는 로그인 항목 설정 화면을 연다 [4-g]. Electron에는 이에 해당하는 API가 없다(`electron.d.ts`에서 찾지 못함) [8].
- `kSMErrorInvalidSignature`("The app's code signature doesn't meet the requirements to perform the operation")라는 오류가 있지만 [4-h], **mainApp에 어떤 서명이 필요한지는 Apple 문서에 적혀 있지 않다.**
- 등록된 항목은 시스템 설정 > 일반 > 로그인 항목에서 볼 수 있다. `sfltool dumpbtm`은 로그인·백그라운드 항목 상태를 출력하고, `sfltool resetbtm`은 모든 서드파티 항목을 초기 상태로 되돌린다 [4-j] [6-d].

### 3.3 ad-hoc 서명에서 되는가: 근거 모음

| 근거                                | 내용                                                                                                                                                                                                                                                                                                                     | 말해 주는 것                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Electron `app.md` [1-e]             | "your app should be code signed and notarized for login item settings to work reliably. When an app isn't packaged, code signed, and notarized, `openAtLogin` may silently fail to take effect."                                                                                                                         | 조건을 "권장"으로만 쓴다. ad-hoc을 따로 말하지 않는다                                                                |
| Electron 코드서명 튜토리얼 [1-m]    | "an unsigned or ad-hoc signed app may behave inconsistently", 로그인 항목은 "silently failing to register" 할 수 있다                                                                                                                                                                                                    | ad-hoc을 위험군에 넣는다                                                                                             |
| 문서화 이슈 #45802 [3-d]            | 이슈 작성자(#45672에 답한 Electron 쪽 답변자): "For each of these APIs, we should figure out if it's code signing or notarization that makes a difference."                                                                                                                                                              | Electron 팀도 서명과 공증 중 무엇이 필요한지 가려내지 않았다. 이 이슈로 생긴 문서 PR #52336/#52337이 위 문구다 [3-e] |
| 이슈 #45672 [3-c]                   | 서명·공증 없는 x64 앱에서 Electron 34는 로그인 항목이 등록되지 않았다. 같은 앱이 옛 API를 쓰던 Electron 24에서는 됐다. Electron 쪽 답변자는 "the requirements of the new API are stricter"일 수 있다고 하고, 서명·공증한 앱에서는 "works flawlessly"라고 확인했다                                                        | 서명 없는 앱은 실패한 사례가 있다. ad-hoc 사례는 아니다                                                              |
| Electron CI [2-h] [2-i]             | arm64 macOS 테스트용 `Electron.app`을 `openssl`로 만든 **자체 서명 인증서**로 서명하고 `lsregister`로 등록한다. 테스트 `using SMAppService › can set a login item`은 `setLoginItemSettings({ openAtLogin: true, type: 'mainAppService' })` 직후 `status: 'enabled'`를 기대한다. 이 테스트는 `disabled-tests.json`에 없다 | Apple 발급 인증서나 공증 없이, 승인 단계 없이 `enabled`가 될 수 있다는 근거다. 단 인증서 서명이지 ad-hoc은 아니다    |
| Apple DTS(Quinn), 포럼 799910 [7-a] | 에이전트·데몬 문맥에서 "you should be signing both your embedded helper and your app with the same Apple-issued code-signing identity. If, for example, you are using ad hoc signing … then you will see problems like this."                                                                                            | ad-hoc에서 문제가 생긴다는 Apple 직원의 말이다. mainApp에 대한 말은 아니다                                           |
| Apple TN3127 [4-q]                  | "Ad hoc signed code … has a DR but it's tied to that specific version of the code. In both cases macOS can't reliably track the identity of the code."                                                                                                                                                                   | ad-hoc 앱은 다시 빌드하면 macOS가 다른 앱으로 본다                                                                   |
| 이 Mac 실측 [9]                     | `/Applications/Tasker.app`: `Signature=adhoc`, `TeamIdentifier=not set`, designated requirement `cdhash H"…"`, `spctl` rejected                                                                                                                                                                                          | Tasker는 위 TN3127의 경우에 해당한다                                                                                 |

정리:

- 1차 자료로는 **"ad-hoc에서 된다/안 된다"를 가를 수 없다.** 가능한 결과는 세 가지다(추론).
  - (가) 그냥 등록되고 다음 로그인에 실행된다.
  - (나) 등록 단계에서 `kSMErrorInvalidSignature`나 "Operation not permitted"(mainApp에서 이 오류를 본 보고가 있다 [7-b])로 실패한다. JS에는 아무것도 오지 않고 `status`가 `not-registered`로 남는다.
  - (다) 등록은 되지만, 다시 빌드해 cdhash가 바뀌면 등록이 끊기거나 목록에 항목이 새로 생긴다.
- 알림과의 차이: 알림은 권한을 요청하는 단계에서 막혔다. `SMAppService.mainApp`은 API에 권한 요청 창이 없다. 문제가 생긴다면 서명 검사(나)나 빌드마다 바뀌는 신원(다)일 가능성이 크다(추론).
- 인증서 서명이 필요하다고 판명되면 v2의 키체인 허용 창 문제가 다시 생긴다. 참고로 Electron CI 스크립트는 전용 키체인을 만들고 `security set-key-partition-list -S apple-tool:,apple:,codesign:`으로 `codesign`이 허용 창 없이 키를 쓰게 한다 [2-i]. 이는 "항상 허용"과 같은 종류의 보안 부담이다(추론).

### 3.4 대안: 사용자가 시스템 설정에서 직접 추가

- Apple: 시스템 설정 > 일반 > 로그인 항목 및 확장 프로그램(Login Items & Extensions) > "로그인 시 열기"(Open at Login) 목록 아래의 추가 버튼으로 앱을 고른다 [6-c] [6-b]. 페이지에 서명 조건은 없다.
- 앱 쪽에서 생기는 일(추론, 실측 필요):
  - Electron의 `getLoginItemSettings()`는 `SMAppService.mainApp`의 상태만 읽는다 [2-b]. 사용자가 직접 넣은 항목이 이 상태에 잡히는지는 알 수 없다. 앱 안 설정의 스위치가 꺼진 채로 보일 수 있다.
  - 로그인 때 창을 띄우지 않으려면 `wasOpenedAtLogin`이 필요하다. 직접 넣은 항목으로 실행될 때도 `keyAELaunchedAsLogInItem`이 오는지는 확인하지 못했다.
- 로그인할 때 Shift 키를 누르고 있으면 그 세션에서는 로그인 항목이 열리지 않는다 [6-c].

### 3.5 로그인 때 창 없이 아이콘만 띄우기

- Electron 44에서 `openAsHidden`이 없어졌다 [3-b] [1-e]. `ready` 때 `getLoginItemSettings().wasOpenedAtLogin`을 보고 창을 만들지 않으면 된다 [1-d] [2-d](설계 제안). 이 값이 SMAppService로 실행됐을 때 실제로 `true`가 되는지는 실측해야 한다.

## 4. 결론 표

| 기능                                                 | 되는가                                          | 조건                                                                            | 보안 경계 영향                                                                                     | 실측 필요                                                                                                       |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 메뉴 막대 아이콘 표시(다크 모드 대응)                | 된다(문서상 서명 조건 없음)                     | `ready` 뒤에 만들고 참조를 유지한다. 템플릿 이미지(`setTemplateImage(true)`)    | 없음                                                                                               | 예: ad-hoc 빌드에서 표시되는지, "Allow in the Menu Bar"에 항목이 생기는지, 다시 빌드한 뒤에도 설정이 유지되는지 |
| 메뉴에서 오늘 할 일 보기·체크                        | 된다                                            | 체크박스 항목. 데이터가 바뀌면 메뉴를 다시 만든다. 한 번 체크하면 메뉴가 닫힌다 | 새 화면 없음. 메인이 데이터를 바꾸는 길이 생긴다(2.4)                                              | 조금: 체크 뒤 메뉴가 닫히는 쓰임새                                                                              |
| 메뉴에서 빠른 추가 입력                              | 메뉴만으로는 안 된다                            | 창이 필요하다                                                                   | 아래 두 줄                                                                                         | —                                                                                                               |
| 빠른 추가: 기존 창을 띄워 ⌘N 열기                    | 된다                                            | IPC 하나(설정 ⌘,과 같은 방식)                                                   | 없음                                                                                               | 아니오                                                                                                          |
| 빠른 추가: 팝오버 창                                 | 된다                                            | `BrowserWindow` + 위치 계산 + `blur`에서 숨김                                   | "새 창 없음" 규칙 변경, preload 전체 권한, 데이터 주인 둘, `getFocusedWindow`·`activate` 처리 수정 | 예                                                                                                              |
| 창을 닫아도 메뉴 막대에 남기                         | 된다                                            | `window-all-closed`에서 종료하지 않는다. 메뉴에 "종료"                          | 없음(v1 결정을 바꿈)                                                                               | 아니오                                                                                                          |
| Dock 아이콘 숨기기                                   | 된다                                            | `dock.hide()`/`show()`, `accessory`, `LSUIElement` 중 하나                      | 없음                                                                                               | 예: 앱 메뉴가 없을 때 ⌘Z·⌘,·⌘C/⌘V                                                                               |
| 남은 개수 표시                                       | 아이콘 옆 글자는 된다. Dock 배지는 안 될 가능성 | `tray.setTitle` / `dock.setBadge`는 알림 권한 필요                              | 없음                                                                                               | 배지만                                                                                                          |
| 로그인 자동 실행(앱 안 설정, `setLoginItemSettings`) | **ad-hoc에서는 미확인**                         | `SMAppService.mainApp`. 문서는 서명·공증을 권하고, CI는 자체 서명 인증서로 됨   | 없음                                                                                               | **예(핵심)**: 등록 결과, 다시 빌드한 뒤, 로그인 때 실행                                                         |
| 로그인 자동 실행(사용자가 시스템 설정에서)           | 문서상 조건 없음                                | 사용자가 직접 추가한다                                                          | 없음                                                                                               | 예: 앱이 상태를 읽을 수 있는지, `wasOpenedAtLogin`                                                              |

## 5. 그릴링 질문

1. **메뉴 막대 아이콘으로 무엇을 할 수 있어야 하나?** 보기만 / 오늘 할 일 체크 / 빠른 추가. 빠른 추가를 넣는다면 기존 창을 띄워 ⌘N을 열지(경계 유지), 팝오버 창을 만들지(경계 변경, 데이터 주인 문제)를 고른다.
2. **창을 닫으면 종료하는 대신 메뉴 막대에 남을까?** 남는다면 Dock 아이콘도 숨길지(앱 메뉴와 단축키에 영향), 종료는 어디서 할지(메뉴 막대 아이콘 메뉴, ⌘Q)를 정한다.
3. **메뉴에서 체크한 것을 창에서 ⌘Z로 되돌릴 수 있어야 하나?** "예"라면 창이 없을 때도 화면이 살아 있어야 하므로 창을 숨기기만 하는 방식(2.4 나)이 맞다. "아니오"라면 메인이 데이터를 직접 바꾸는 방식(2.4 가)도 된다.
4. **로그인 자동 실행을 앱 안 설정으로 둘까, 시스템 설정 안내만 할까?** 앱 안 설정은 6장 B의 ad-hoc 실측 결과가 조건이다. 안 된다면 서명 방식(자체 서명 인증서 + 키체인 처리, 또는 유료 Apple Developer ID)을 알림과 함께 다시 볼지 정한다.
5. **메뉴 막대 아이콘을 끄는 설정을 둘까?** Apple은 사용자가 숨길 수 있게 하라고 권한다. 그리고 로그인으로 실행됐을 때 창 없이 아이콘만 띄울까?

## 6. 그릴링 뒤 실측할 것 (시스템 설정을 바꾸므로 이번에는 하지 않음)

v2 알림 때처럼 빌드본(`/Applications/Tasker.app`)에 테스트용 실행 인자를 잠깐 넣고, 터미널에서 `--enable-logging=stderr`로 실행해 확인한 뒤 지운다(`macos-notifications.md` "실측 결과"). dev 실행(`Electron.app`, 번들 ID `com.github.Electron`)으로는 하지 않는다. 다른 Electron 프로젝트와 번들 ID를 같이 쓰기 때문이다.

- **A. 메뉴 막대 아이콘(ad-hoc).** 아이콘이 보이는지, 라이트·다크 모드에서 색이 바뀌는지, 메뉴의 체크박스가 동작하는지 본다. 시스템 설정 > 메뉴 막대 > "Allow in the Menu Bar"에 Tasker가 생기는지, 꺼 두면 앱에서 무엇이 보이는지, 다시 빌드한 뒤에도 그 설정이 유지되는지 확인한다.
- **B. 로그인 항목(ad-hoc), 가장 중요.**
  1. `setLoginItemSettings({ openAtLogin: true })` 직후 `getLoginItemSettings()`의 `status`·`openAtLogin`을 출력한다. 로그에 `Unable to set login item: …`가 찍히는지 본다 [2-b].
  2. 시스템 설정 로그인 항목 목록에 Tasker가 생기는지, 알림이 뜨는지 확인한다.
  3. 로그아웃했다가 로그인해서 Tasker가 실행되는지, `wasOpenedAtLogin`이 `true`인지 확인한다.
  4. 다시 빌드해 cdhash를 바꾸고 설치한 뒤 3을 되풀이한다.
  5. 끝나면 `openAtLogin: false`로 해제하고 목록에서 사라졌는지 확인한다. `sfltool resetbtm`은 다른 앱의 항목까지 초기화하므로 쓰지 않는다 [4-j].
- **C. 사용자가 직접 추가.** 시스템 설정에서 Tasker를 추가한 뒤 `getLoginItemSettings()` 값과, 로그인으로 실행됐을 때 `wasOpenedAtLogin`을 본다.
- **D. Dock을 숨긴 상태의 단축키.** `accessory`나 `dock.hide()` 상태에서 창에 포커스를 두고 ⌘Z·⇧⌘Z·⌘,·⌘C·⌘V·⌘Q가 동작하는지 본다.

## 7. 실측 결과 (2026-12-11, v3 설치본)

v3 구현 뒤 `npm run dist`로 만든 앱(ad-hoc 서명, `Identifier=local.tasker.app`, `TeamIdentifier=not set`)을 `/Applications/Tasker.app`에 설치하고, `--inspect`로 켜서 메인 프로세스에서 Electron API를 직접 불렀다. 이 셸은 손쉬운 사용·화면 기록 권한이 없어 실제 클릭과 화면 캡처는 하지 못했다.

- **A. 메뉴 막대 아이콘:** `Tray` 하나가 만들어지고 `getBounds()`가 `{ width: 32, height: 30 }`(메뉴 막대 안의 자리)였다. 데이터가 비어 있어 `getTitle()`은 `""`(0이면 숫자를 적지 않는 규칙대로)이다. 라이트·다크에서의 모습, 실제 클릭, 시스템 설정 > 메뉴 막대 허용 목록은 사람이 본다.
- **B. 로그인 항목(ad-hoc):**
  1. 처음 `getLoginItemSettings().status`는 `not-found`였다.
  2. `setLoginItemSettings({ openAtLogin: true })` 직후와 2초 뒤 모두 `status: 'enabled'`, `openAtLogin: true`. stderr에 `Unable to set login item`은 없었다.
  3. `sfltool dumpbtm`(읽기 전용)에 `Name: Tasker`, `Type: app`, `Identifier: 2.local.tasker.app`, `URL: file:///Applications/Tasker.app/`, `Disposition: [enabled, allowed, notified]`로 올라갔다.
  4. `openAtLogin: false`로 해제하자 `status: 'not-registered'`, dumpbtm의 같은 항목이 `Generation: 2`, `Disposition: [disabled, allowed, notified]`가 됐다. `sfltool resetbtm`은 쓰지 않았다.
  - **결론:** ad-hoc 서명으로도 `SMAppService.mainApp` 등록이 된다. 그래서 설정 화면은 켜기 칸을 그대로 둔다(`CAN_REGISTER_LOGIN_ITEM = true`).
  - **남은 확인(사람):** 켜고 로그아웃했다가 로그인하면 실제로 실행되는지, 다시 빌드해 설치(cdhash가 바뀜)한 뒤에도 켜진 상태가 유지되는지, 시스템 설정 목록에 Tasker가 하나만 있는지. 같은 코드를 다시 빌드하면 cdhash가 같을 수 있어 이번에는 하지 않았다.
- **C. 직접 추가:** 하지 않았다(시스템 설정 화면을 눌러야 함).
- **D. Dock 숨김 상태의 단축키:** v3는 Dock 아이콘을 숨기지 않으므로(ADR 0006) 볼 필요가 없어졌다.
- 실제 데이터: 설치본을 켰다 끄는 동안 데이터 폴더에 `data.json`이 생기지 않았다(빈 데이터로 켜져 저장할 변경이 없었음).

## 확인하지 못한 것

- ad-hoc 서명 앱에서 `SMAppService.mainApp.register()`가 성공하는지, 승인을 요구하는지, 알림이 뜨는지, 다시 빌드한 뒤에도 유지되는지. 데몬을 등록할 때는 "Background Items Added" 알림이 뜨고 시스템이 그 응답을 기억한다는 Apple 직원 글이 있지만 [7-d], mainApp도 그런지는 찾지 못했다.
- macOS 로그인 항목 데이터베이스(BTM)가 ad-hoc 앱을 무엇으로 알아보는지(cdhash, 번들 ID, 경로). Apple Platform Deployment 문서는 관리 규칙에 번들 ID와 Team ID를 쓴다고만 적었다 [6-d]. ad-hoc 앱에는 Team ID가 없다 [9].
- Electron CI의 `can set a login item` 테스트가 실제로 통과하고 있는지(비활성 목록에 없다는 것만 확인)와, CI 러너의 macOS 정책이 일반 Mac과 같은지.
- "Allow in the Menu Bar" 목록이 앱을 무엇으로 알아보는지, 메뉴 막대 아이콘이 꺼졌을 때 앱이 알 방법이 있는지. 포럼에는 지운 앱의 항목이 목록에 남는다는 사용자 보고만 있다(Apple 직원 답변 없음) [7-c].
- `accessory`·`LSUIElement` 상태에서 앱 메뉴의 단축키가 동작하는지.
- `keyAELaunchedAsLogInItem`이 SMAppService 실행과 직접 추가한 항목의 실행 때 오는지.
- Tray 메뉴가 열릴 때 `menu-will-show`가 실제로 오는지(소스만 읽음).
- 메뉴 항목이 닫히지 않게 하는 방법이 macOS에 있는지. Electron 문서·소스에서는 찾지 못했다.

## 참고 자료

**[1] Electron 문서 (v45.6.2 태그 원문, `https://github.com/electron/electron/blob/v45.6.2/` 아래)**

- [1-a] `docs/api/app.md` 50–59행 `window-all-closed`
- [1-b] `docs/api/app.md` 144–153행 `activate`
- [1-c] `docs/api/app.md` 1271–1281행 `setActivationPolicy`
- [1-d] `docs/api/app.md` 1636–1666행 `getLoginItemSettings`
- [1-e] `docs/api/app.md` 1668–1727행 `setLoginItemSettings` (IMPORTANT 1678–1681행)
- [1-f] `docs/api/dock.md` 42–48행 `setBadge`(알림 권한), 55–60행 `hide`(1초 문제)
- [1-g] `docs/api/tray.md` 68–73행(macOS 아이콘), 79–90행(`guid`), 98–106행 `click`, 185–195행 `mouse-up`, 259–265행 `setTitle`, 312–336행 `popUpContextMenu`·`setContextMenu`·`getBounds`
- [1-h] `docs/tutorial/tray.md` 13–15행(menu bar extras), 31–42행(창을 닫아도 남기), 58–59행(참조 유지), 66행(`ready` 뒤), 77–78행(탑 레벨 `enabled`·`visible`), 69행(`role: 'quit'`)
- [1-i] `docs/api/native-image.md` 110–121행 Template Image, 366–374행 `setTemplateImage`
- [1-j] `docs/api/menu-item.md` 26–44행(종류·`sublabel`·`checked`), 84–86행 `label`, 148–172행(동적으로 바꿀 수 있는 속성, `checkbox` 동작)
- [1-k] `docs/api/structures/base-window-options.md` 158–167행 `type: 'panel'`
- [1-l] `docs/api/browser-window.md` 186–194행 `close`, 251–253행 `blur`
- [1-m] `docs/tutorial/code-signing.md` 79–98행 "macOS APIs that require code signing"
- [1-n] `docs/api/menu.md` 191–205행 `menu-will-show`·`menu-will-close`

**[2] Electron 소스·테스트 (v45.6.2)**

- [2-a] `shell/browser/ui/tray_icon_cocoa.mm`: 51–60행(`NSStatusItem` 생성), 70–72행(`autosaveName`), 199–235행(클릭 시 메뉴), 245–273행(`popUpContextMenu`), 418–427행(`SetContextMenu`)
- [2-b] `shell/common/platform_util_mac.mm`: 30–61행(오류 문구, `kSMErrorInvalidSignature` 43–45행), 63–83행(`GetServiceForType`), 197–224행(상태 변환, 등록·해제, 오류는 로그만)
- [2-c] `shell/browser/browser_mac.mm`: 375–405행(`Get`/`SetLoginItemSettings`, 반환값 버림, `openAtLogin = status == "enabled"`), 440–505행(`DockHide`/`DockShow`)
- [2-d] `shell/browser/mac/electron_application_delegate.mm` 88–94행 (`keyAELaunchedAsLogInItem`)
- [2-e] `shell/browser/api/electron_api_app_mac.mm` 36–52행 (`setActivationPolicy`)
- [2-f] `shell/common/api/electron_api_native_image.cc` 102–105행, 503–507행(이름으로 템플릿 판정), `shell/common/api/electron_api_native_image_mac.mm` 284–290행
- [2-g] `shell/browser/ui/cocoa/electron_menu_controller.mm` 671–683행(`menuWillOpen` → `MenuWillShow`), `shell/browser/api/electron_api_menu.cc` 555–563행
- [2-h] `spec/api-app.spec.ts` 932–934행(macOS는 arm64에서만 실행), 1026–1038행(`using SMAppService › can set a login item`), `spec/disabled-tests.json`
- [2-i] `.github/workflows/pipeline-segment-electron-test.yml` 334–354행(자체 서명 인증서로 서명, `lsregister`), `script/codesign/generate-identity.sh`(`openssl`, 전용 키체인, `set-key-partition-list`), `script/codesign/get-trusted-identity.sh`

**[3] Electron 이슈·PR**

- [3-a] PR #37244 "feat: update `app.{set|get}LoginItemSettings(settings)`": https://github.com/electron/electron/pull/37244
- [3-b] PR #52351 "chore!: remove deprecated macOS login item API": https://github.com/electron/electron/pull/52351
- [3-c] 이슈 #45672 "setLoginItemSettings openAtLogin not working on macOS": https://github.com/electron/electron/issues/45672
- [3-d] 이슈 #45802 "Document which APIs require code signing and/or notarization": https://github.com/electron/electron/issues/45802
- [3-e] PR #52336·#52337 "docs: document macOS APIs that require code signing": https://github.com/electron/electron/pull/52336 , https://github.com/electron/electron/pull/52337
- [3-f] PR #56251 "feat: add MenuItem closeMenuOnClick option on Linux and Windows"(열림, 2026-12-07): https://github.com/electron/electron/pull/56251

**[4] Apple 개발자 문서**

- [4-a] SMAppService: https://developer.apple.com/documentation/servicemanagement/smappservice
- [4-b] mainApp: https://developer.apple.com/documentation/servicemanagement/smappservice/mainapp
- [4-c] register(): https://developer.apple.com/documentation/servicemanagement/smappservice/register()
- [4-d] unregister(): https://developer.apple.com/documentation/servicemanagement/smappservice/unregister()
- [4-e] Status.requiresApproval: https://developer.apple.com/documentation/servicemanagement/smappservice/status-swift.enum/requiresapproval
- [4-f] Status.enabled / notRegistered / notFound: https://developer.apple.com/documentation/servicemanagement/smappservice/status-swift.enum/enabled (같은 경로의 notregistered, notfound)
- [4-g] openSystemSettingsLoginItems(): https://developer.apple.com/documentation/servicemanagement/smappservice/opensystemsettingsloginitems()
- [4-h] kSMErrorInvalidSignature: https://developer.apple.com/documentation/servicemanagement/ksmerrorinvalidsignature
- [4-i] SMLoginItemSetEnabled (macOS 13부터 register 사용 안내): https://developer.apple.com/documentation/servicemanagement/smloginitemsetenabled(_:_:)
- [4-j] Updating your app package installer to use the new Service Management API (System Settings > General > Login Items, `sfltool resetbtm`): https://developer.apple.com/documentation/servicemanagement/updating-your-app-package-installer-to-use-the-new-service-management-api
- [4-n] NSStatusItem: https://developer.apple.com/documentation/appkit/nsstatusitem
- [4-o] NSStatusBar: https://developer.apple.com/documentation/appkit/nsstatusbar
- [4-p] NSImage.isTemplate: https://developer.apple.com/documentation/appkit/nsimage/istemplate
- [4-q] TN3127 Inside Code Signing: Requirements, "Designated requirement": https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements
- [4-r] LSUIElement: https://developer.apple.com/documentation/bundleresources/information-property-list/lsuielement
- [4-s] NSApplication.ActivationPolicy.accessory: https://developer.apple.com/documentation/appkit/nsapplication/activationpolicy-swift.enum/accessory

**[5] Apple HIG — The menu bar, "Menu bar extras"** (변경 기록 마지막 2025-06-09): https://developer.apple.com/design/human-interface-guidelines/the-menu-bar

**[6] Apple 지원 문서**

- [6-a] Change Menu Bar settings on Mac (macOS Tahoe 26 판, "Allow in the Menu Bar"): https://support.apple.com/guide/mac-help/change-menu-bar-settings-mchlad96d366/26/mac/26 (macOS 27 판: https://support.apple.com/guide/mac-help/change-menu-bar-settings-mchlad96d366/mac)
- [6-b] Change Login Items & Extensions settings on Mac (macOS 27 판): https://support.apple.com/guide/mac-help/change-login-items-extensions-settings-mtusr003/mac
- [6-c] Open items automatically when you log in on Mac (macOS 27 판, 추가·제거, Shift 키): https://support.apple.com/guide/mac-help/open-items-automatically-when-you-log-in-mh15189/mac
- [6-d] Apple Platform Deployment — Manage login items and background tasks on Mac (2025-12-17, 규칙 종류 `TeamIdentifier`·`BundleIdentifier`, `sfltool dumpbtm`·`resetbtm`): https://support.apple.com/guide/deployment/manage-login-items-background-tasks-mac-depdca572563/web

**[7] Apple 개발자 포럼**

- [7-a] "SMAppService Sample Code seems broken"(2025-09), DTS Engineer(Quinn)의 ad-hoc 서명 답변: https://developer.apple.com/forums/thread/799910
- [7-b] "SMAppService: How to recover from …"(2022-06), `mainAppService` "Operation not permitted" 보고. Apple 엔지니어는 이미 launchd에 올라간 plist를 원인 예로 들었고, mainApp 사례에는 답이 없다: https://developer.apple.com/forums/thread/707482
- [7-c] "Ghost entry remains in 'Allow in Menu Bar' after app deletion"(2025-07, 사용자 보고만 있음): https://developer.apple.com/forums/thread/792456
- [7-d] "Getting Started with SMAppService"(Quinn, 2025-09, 데몬 중심, "Background Items Added" 알림과 `resetbtm`): https://developer.apple.com/forums/thread/802443

**[8] 이 레포·설치본**

- `src/main/index.ts` 30–40행(`fromApp`), 57–67행(이동·새 창 차단), 72–83행(`getFocusedWindow`), 85–146행(앱 메뉴), 191–194행(`window-all-closed`·`activate`)
- `src/main/security.ts` 18–23행(`isAppUrl`, 쿼리를 보지 않음)
- `src/renderer/src/app/useTasker.ts` 46행(`load`), 56행(전체 `save`), 79행(`saveSync`)
- `src/renderer/src/app/holidays.ts`(공휴일 목록이 renderer에 있음), `src/shared/domain/queries.ts`(질의가 `today`·`holidays`를 받음)
- `docs/design/modules.md` 3장 "보안 경계", `docs/spec-v2.md` 135·236·244행, `docs/research/macos-notifications.md`
- `node_modules/electron/electron.d.ts` 23362–23389행(`LoginItemSettings`), 1814행(`setActivationPolicy`)
- `node_modules/app-builder-lib/out/options/macOptions.d.ts` 111–113행(`extendInfo`, electron-builder 26.18.0)

**[9] 이 Mac에서 잰 값 (읽기 전용, 2026-12-11)**: `sw_vers`(26.6); `codesign -dv --verbose=2`, `codesign -d -r-`, `spctl -a -vv` on `/Applications/Tasker.app`(`Signature=adhoc`, `TeamIdentifier=not set`, DR `cdhash`, rejected); `PlistBuddy -c Print …/Info.plist`(`LSUIElement` 없음, `LSMinimumSystemVersion` 13.0).
