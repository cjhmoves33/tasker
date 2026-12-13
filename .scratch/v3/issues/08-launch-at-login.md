# 08: 맥 켤 때 자동 실행

**What to build:** 설정 화면에 "맥 켤 때 자동 실행" 켜기 칸을 둔다. 지금 앱 서명(ad-hoc)으로 로그인 항목 등록이 안 되면 켜기 칸 대신 시스템 설정에서 직접 추가하는 안내와 그 화면을 여는 버튼을 둔다.

**Blocked by:** 06 (메인 프로세스 시작 코드), 07과 동시에 하지 않는다

**Status:** ready-for-human

**GitHub:** #9로 옮겼다(2026-12-13). 이후 기록은 그 이슈에 남긴다.

**권장 effort:** high · **참고:** `docs/spec-v3.md` 사용자 이야기 45~48, 구현 결정 → 맥 켤 때 자동 실행, `docs/research/macos-menubar-login-item.md` 3장·6장 B·C

- [x] 첫 단계로 설치본에서 실측한다(조사 6장 B 1·2·4·5) — 2026-12-11 메인 세션이 설치 때 함(조사 문서 7장 B, 아래 댓글). 다시 빌드 뒤 유지는 사람 확인으로: 등록 직후 상태, 시스템 설정 로그인 항목 목록, 다시 빌드해 설치한 뒤의 상태, 해제 후 목록에서 사라짐. 등록은 확인 뒤 바로 해제한다. `sfltool resetbtm`은 쓰지 않는다. 결과를 조사 문서와 티켓 댓글에 적는다 — **메인 세션이 마지막에 `/Applications`에 설치할 때 한다**(그래서 화면은 아래 두 갈래를 모두 처리하게 만들었다. 절차는 Comments "남은 것")
- [x] 되면: 설정 화면 새 구역에 켜기 칸. 열 때마다 OS에서 실제 상태를 읽어 보여 준다. 켰는데 OS가 켜진 상태로 돌려주지 않으면 칸을 끈 상태로 돌리고 안내를 띄운다
- [x] 안 되면: 켜기 칸 대신 시스템 설정 > 일반 > 로그인 항목에서 Tasker를 직접 추가하는 방법과, 그 화면을 여는 버튼(`app/loginItem.ts`의 `CAN_REGISTER_LOGIN_ITEM`을 `false`로 바꾸면 이 모양이 된다. 실측 결과에 따라 메인 세션이 정한다)
- [x] 자동 실행 상태는 앱 데이터가 아니다. 실행 취소 대상이 아니고 데이터 파일에 들어가지 않는다
- [x] 자동 실행으로 켜질 때도 창을 연다(보통 실행과 구분하지 않음)
- [x] 새 IPC는 보낸 쪽이 앱 화면인지 확인한다
- [x] 캡처: 설정 화면의 새 구역(라이트·다크)
- [ ] 사람 확인: 켜고 로그아웃했다가 로그인하면 창과 메뉴 막대 아이콘이 뜨는지, 끄면 로그인 항목에서 사라지는지

## Comments

- 2026-12-11 구현(이 댓글과 같은 커밋 `feat: 맥 켤 때 자동 실행 (v3 티켓 08)`). 설치본 실측(첫 체크 항목)은 메인 세션이 마지막에 `/Applications`에 설치할 때 하기로 해서, 화면은 실측 결과의 두 갈래(켜기 칸 / 안내만)를 모두 처리하게 만들었다. 남은 것은 실측과 사람 확인이라 ready-for-human으로 둔다.
- 확인한 것
  - 테스트 250개 통과(시작 241개 + 구역에 보일 것 `loginItem.test.ts` 7개 + main 형식 확인 2개), typecheck 통과, `npm run build` 성공, `npx astryx doctor --built out/renderer` 통과(pass 25, warn 0, fail 0).
  - 캡처(`scripts/capture/shot.sh`, 표본 `seed.json`, 개발 실행 흉내 `TASKER_LOGIN_ITEM`, 설정 톱니를 누르고 켜기 칸을 누른 뒤 찍음): `out/capture/08-login-{off,on,approval,failed}-{light,dark}.png` 8장을 직접 봤다. 꺼짐(안내 없음), 켜짐(칸 켜짐, 안내 없음), 승인 필요(칸 꺼짐 + 노란 안내 "macOS의 승인이 필요합니다" + "로그인 항목 설정 열기"), 실패(칸 꺼짐 + "자동 실행을 켜지 못했습니다"와 직접 추가하는 법 + 같은 버튼). 다크에서도 글자·칸·안내 대비가 보인다. 구역은 설정 화면 맨 위, 구분선 아래가 쉬는 날이다.
  - 흐름(캡처 실행의 `TASKER_SCRIPT`로 DOM을 읽음): `enabled`로 켜기 → 켜짐 → 설정을 닫았다 다시 열면 main에서 다시 읽어 켜짐 → 끄기 → 꺼짐(`[login-item] 끄기(흉내) → not-registered`) → 다시 켜기 → 켜짐. `requires-approval`로 켜기 → 칸 꺼짐 + 승인 안내, 닫았다 열어도(누르지 않은 상태에서 읽어도) 승인 안내. `not-found`로 켜기 → 칸 꺼짐 + 실패 안내, 닫았다 열면 안내 없음(누르지 않았으므로). 창 `focus` 때 다시 읽는다. 안내 버튼을 누르면 main이 `[login-items-settings] x-apple.systempreferences:com.apple.LoginItems-Settings.extension`을 남긴다(캡처 중이라 열지 않음).
  - 시스템 설정을 여는 주소의 근거(1차 자료, 이 Mac): `System Settings.app` Info.plist의 `CFBundleURLTypes`가 `x-apple.systempreferences` 스킴을 받고, `/System/Library/ExtensionKit/Extensions/LoginItems.appex`의 번들 ID가 `com.apple.LoginItems-Settings.extension`이며, macOS dyld 공유 캐시에 `x-apple.systempreferences:com.apple.LoginItems-Settings.extension`(과 `…?BackgroundItems`) 글자가 그대로 있다. Electron 45에는 `openSystemSettingsLoginItems`에 해당하는 API가 없다(조사 3.2). 실제로 열어 보지는 않았다(사용자 화면에 시스템 설정이 뜨므로). 경로 글자 "로그인 항목 및 확장 프로그램", "로그인 시 열기"는 같은 appex의 한국어 문구(`InfoPlist.loctable`·`Localizable.loctable`)에서 가져왔다.
  - 개발 실행은 `app.isPackaged`가 false면 늘 흉내라서 이번 작업에서 OS 로그인 항목을 읽거나 바꾼 적이 없다. 설치본과 실제 데이터도 건드리지 않았다(캡처 데이터는 `out/capture/data`).
- 정한 것
  - 구역 이름은 "자동 실행"(명세 "설정 화면의 자동 실행 구역"), 켜기 칸 글자는 "맥 켤 때 자동 실행". 설명 한 줄: "맥에 로그인할 때 Tasker 창과 메뉴 막대 아이콘을 함께 엽니다. 이 설정은 macOS 로그인 항목에 있어서 실행 취소되지 않습니다." 짧은 구역이라 설정 화면 맨 위에 두고 긴 쉬는 날 표를 아래로 뒀다.
  - IPC 셋: `getLoginItem`, `setLoginItem(on)`(등록·해제 후 곧바로 다시 읽은 상태를 돌려줌. Electron이 실패를 JS로 알리지 않으므로 상태로만 판단), `openLoginItemsSettings`(주소는 main이 정한다). 모두 `fromApp`, 켜기·끄기 값은 `security.ts`의 `openAtLoginFrom`, OS 상태 값은 `loginItemStatusFrom`으로 거른다. OS가 모르는 상태를 주면 읽기 실패로 돌린다.
  - 보일 것은 순수 함수 `loginItemView`(`src/renderer/src/app/loginItem.ts`)가 정한다. 칸은 `enabled`일 때만 켠다. 켰는데 아니면 실패 안내, 승인 대기면 누르지 않았어도 승인 안내(사용자가 시스템 설정에서 할 일이 있으므로), 껐는데 여전히 `enabled`면 칸을 켠 채로 두고 "끄지 못했습니다" 안내(명세에 없음, 켜기 실패와 같은 방향으로), 읽기 실패면 칸을 끄고 "상태를 읽지 못했습니다" 안내. 열 때 `not-registered`·`not-found`면 안내 없이 꺼짐.
  - "앱이 등록할 수 있는가" 분기는 같은 파일의 `CAN_REGISTER_LOGIN_ITEM` 한 군데다. `false`면 켜기 칸 없이 "시스템 설정에서 직접 추가하세요" 안내(`manual`)와 버튼만 둔다(승인 대기로 읽히면 승인 안내). 테스트도 이 분기를 덮는다.
  - 누르면 칸을 누른 쪽으로 먼저 보이고 돌아가는 표시(`isLoading`)를 띄운 뒤, 돌아온 상태로 바꾼다. 그래서 실패하면 칸이 켜졌다가 꺼진 상태로 돌아간다(명세 "칸을 끈 상태로 돌리고"). 읽는 중·바꾸는 중에는 누를 수 없다.
  - 승인 대기에서 칸은 꺼져 보이므로 누르면 다시 등록한다(앱에서 승인 대기를 "해제"하는 길은 두지 않았다. 시스템 설정에서 뺀다).
  - 창이 다시 포커스를 받으면 다시 읽는다. 안내 버튼으로 시스템 설정에 가서 허용·추가하고 돌아왔을 때 설정 화면을 닫았다 열지 않아도 바뀐 상태가 보이게.
  - 개발 실행은 흉내만 쓴다(`TASKER_LOGIN_ITEM`, 켰을 때 OS가 돌려줄 상태, 없으면 `enabled`. 처음과 끈 뒤는 `not-registered`). 패키지 앱에서는 읽지 않는 기존 `devEnv` 방식이고, 개발 실행은 이 값이 없어도 OS를 건드리지 않는다. "끄기 실패"는 흉내 내지 않았다(순수 함수 테스트만).
  - 자동 실행으로 켜질 때 따로 하는 일은 없다. `whenReady`에서 창과 메뉴 막대 아이콘을 만드는 보통 실행 그대로다(`wasOpenedAtLogin`을 읽지 않는다).
- 남은 것
  - **설치본 실측(메인 세션이 설치 때, 조사 6장 B·C).** 시스템 설정을 바꾸므로 확인 뒤 바로 해제한다. `sfltool resetbtm`은 쓰지 않는다.
    1. `npm run dist`로 만든 앱을 `/Applications`에 설치하고 터미널에서 `/Applications/Tasker.app/Contents/MacOS/Tasker --enable-logging=stderr`로 켠다. ⌘,로 설정 화면을 열어 처음 칸이 꺼져 있고 안내가 없는지 본다(`not-registered`).
    2. "맥 켤 때 자동 실행"을 켠다. 이것이 `setLoginItemSettings({ openAtLogin: true })` → 곧바로 `getLoginItemSettings().status`다. 칸이 켜진 채면 `enabled`, 승인 안내면 `requires-approval`, 실패 안내면 `not-registered`·`not-found`다. stderr에 `Unable to set login item: …`가 찍히는지 본다. 읽기 전용으로 `sfltool dumpbtm`에서 Tasker 항목을 찾아 상태를 적어도 된다.
    3. 시스템 설정 > 일반 > 로그인 항목 및 확장 프로그램에 Tasker가 생겼는지, 알림("백그라운드 항목 추가됨" 등)이 떴는지 본다. 승인 안내가 떴다면 Tasker를 허용할 자리가 어디인지(로그인 시 열기 / 백그라운드 허용) 보고 안내 문구가 맞는지 확인한다. 안내의 "로그인 항목 설정 열기"가 그 화면을 여는지도 본다.
    4. 로그아웃했다가 로그인해서 창과 메뉴 막대 아이콘이 뜨는지 본다(사람 확인과 같음).
    5. 다시 빌드해(cdhash가 바뀜) 설치하고 설정 화면을 열어 칸이 여전히 켜져 있는지, 시스템 설정 목록에 Tasker가 둘 생기지 않는지, 4를 되풀이한다.
    6. 칸을 꺼서 해제한다(`openAtLogin: false` → 다시 읽기). 칸이 꺼지고 안내가 없는지, 시스템 설정 목록에서 Tasker가 사라졌는지 본다.
    7. (조사 6장 C) 시스템 설정 "로그인 시 열기"의 + 로 Tasker를 직접 넣은 뒤 설정 화면의 칸이 어떻게 보이는지(SMAppService 상태에 잡히지 않으면 꺼짐으로 보일 것) 적고, 다시 − 로 뺀다.
    8. 2에서 등록이 아예 안 되면(늘 실패 안내) `src/renderer/src/app/loginItem.ts`의 `CAN_REGISTER_LOGIN_ITEM`을 `false`로 바꾸고 `loginItem.test.ts`의 기대값과 `docs/design/modules.md` 4장 문장을 맞춘 뒤 다시 빌드한다. 결과는 조사 문서와 이 댓글에 적는다.
  - 사람 확인: 켜고 로그아웃했다가 로그인하면 창과 메뉴 막대 아이콘이 뜨는지, 끄면 로그인 항목에서 사라지는지(위 4·6). 안내 버튼이 실제로 로그인 항목 화면을 여는지.
  - 09에 넘김: 새 IPC는 `fromApp` + `security.ts` 형식 확인 그대로 했다. main 시작 코드에는 `whenReady` 앞에 자동 실행 IPC 세 개가 더해졌을 뿐 `whenReady` 안은 바꾸지 않았다.
- 2026-12-11 메인 세션 설치본 실측(조사 문서 7장 B): ad-hoc 설치본에서 `setLoginItemSettings({ openAtLogin: true })` 직후 `status: enabled`, `sfltool dumpbtm`에 Tasker `[enabled, allowed, notified]`. 해제하면 `not-registered`, 같은 항목 `[disabled, allowed, notified]`. 등록이 되므로 `CAN_REGISTER_LOGIN_ITEM`은 `true` 그대로 둔다. 로그아웃·로그인 실행, 다시 빌드 뒤 유지, 안내 버튼이 로그인 항목 화면을 여는지는 사람 확인.
