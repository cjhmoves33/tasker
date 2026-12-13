# macOS 알림 조사 (v2 "알림: 정시·미리")

- 조사일: 2026-12-09
- 대상: Electron 45.6.2(이 레포에 설치된 버전, `node_modules/electron/package.json`), macOS 26.6(이 Mac, `sw_vers`)
- 근거: electronjs.org 문서, electron/electron 저장소의 `v45.6.2` 태그 소스·PR·이슈, Apple 개발자 문서·지원 문서, Node.js·libuv·Chromium 소스, 이 Mac에서 읽기 전용으로 잰 값(`codesign`, `defaults read` 등). 각 주장 뒤 `[번호]`는 맨 아래 참고 자료 번호다.
- 한계: GUI 앱을 띄우지 않는 조건이라 **알림이 실제로 화면에 뜨는지는 재지 않았다**. 소스를 읽고 추론한 내용은 "(소스 해석)", 제안은 "(설계 제안)"으로 표시했다.

## 요약

1. Electron 42부터 macOS 알림은 `UNUserNotificationCenter`를 쓴다. 서명이 없으면 `failed` 이벤트만 발생하고 알림은 뜨지 않는다. 메인테이너는 PR 리뷰에서 "ad-hoc 서명으로는 안 되고 완전히 서명해야 한다"고 답했다. **Tasker는 ad-hoc 서명이라 지금 빌드로는 알림이 아예 뜨지 않을 수 있고, 이것이 가장 큰 위험이다.** 아직 실측하지 않았다.
2. Electron에는 예약 알림 API가 없다. 소스는 알림을 바로 전달한다(`trigger:nil`). 정시·미리 알림은 메인 프로세스 타이머로 직접 울려야 하고, 앱이 꺼져 있으면 아무것도 울리지 않는다.
3. 지금 Tasker는 창을 모두 닫으면 앱을 끈다(`window-all-closed` → `app.quit()`). 알림이 울리려면 창 없이도 살아 있도록 바꿔야 한다.
4. Node 타이머는 잠든 시간을 포함하는 단조 시계로 잰다. 잠든 사이 지난 알림은 깨어난 직후 늦게 울리고, 시스템 시계·시간대가 바뀌어도 남은 시간은 그대로다. `setTimeout`은 약 24.8일을 넘는 지연을 1ms로 바꿔 버린다.
5. 클릭은 `click`, 버튼(완료·10분 뒤)은 `action` 이벤트로 받는다. 버튼에 따로 필요한 entitlement는 없다. 다만 알림 객체 참조를 잃었을 때와 앱이 맨 앞에 있을 때 뜬 배너를 눌렀을 때는 `click`이 오지 않는다는 보고가 있다.

---

## 1. 알림이 뜨려면 무엇이 필요한가

### 1.1 하부 API: Electron 42에서 `NSUserNotification` → `UNUserNotificationCenter`

- PR #47817 "feat: replace deprecated NSUserNotifications with User Notifications"가 2026-03-05에 main에 들어갔다 [6]. Electron 42 breaking change에는 "macOS notifications now use `UNNotification` API"로 적혀 있다 [1-c] [5]. Electron 42.0.0은 2026-05-05에 나왔다(releases.json) [16].
- 따라서 설치된 45.6.2는 UN 프레임워크를 쓴다. `v45.6.2` 소스는 `UNMutableNotificationContent`·`UNNotificationRequest`로 알림을 만들고 `UNUserNotificationCenter`에 추가한다 [2-a].
- 문서: "On MacOS, notifications use the UNNotification API ... This API requires an application to be code-signed in order for notifications to appear. Unsigned binaries will emit a `failed` event" [1-a].

### 1.2 서명: ad-hoc으로 되는가

| 근거                                                             | 내용                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PR #47817 작성자(Apple의 `Developer-Ecosystem-Engineering` 계정) | "`requestAuthorizationWithOptions` in the new UserNotifications framework requires the caller be code signed." [7-a]                                                                                                                                                               |
| 같은 PR, 문서 리뷰                                               | 초안 문구 "If an application is not code-signed (including ad-hoc signed)"에 erickzhao가 "ad-hoc signed apps will _not_ show notifs?"라고 묻자, VerteDinde가 **"Unfortunately no, they need to be fully signed."**라고 답했다. 이후 문구를 "not code-signed"로 줄였다 [7-b] [7-c]. |
| Electron CI                                                      | 테스트용 `Electron.app`을 **Apple이 발급하지 않은 자체 서명(self-signed) 인증서**로 서명한다. 해당 단계의 주석은 "so that macOS system integrations (UNNotifications, dock bounce, etc.) work in tests"이다 [8]. 이 인증서는 `openssl`로 만들어 사용자 키체인에 넣는다 [9].        |
| Electron 코드서명 튜토리얼                                       | "an unsigned or ad-hoc signed app may behave inconsistently" (이 목록에 Notification은 빠져 있다) [1-d]                                                                                                                                                                            |

정리: 1차 자료가 말하는 조건은 "ad-hoc이 아닌, 인증서로 한 서명"이다. Electron CI 근거로 보면 Apple Developer ID(유료)일 필요는 없고 자체 서명 인증서로도 되는 듯하다. 다만 Tasker에서 직접 잰 결과는 아니다.

**이 Mac에서 잰 서명 상태** (`codesign -dv`, `codesign -d -r-`, `codesign --verify`, `spctl -a`):

```text
/Applications/Tasker.app, release/mac-arm64/Tasker.app
  Identifier=local.tasker.app  Signature=adhoc  flags=0x2(adhoc)  TeamIdentifier=not set
  Sealed Resources 있음, Info.plist 묶임, "valid on disk", "satisfies its Designated Requirement"
  designated => cdhash H"…"          ← 지정 요구사항이 빌드 해시 자체
  spctl(Gatekeeper): rejected
node_modules/electron/dist/Electron.app (dev 실행에 쓰는 앱)
  Identifier=Electron  CFBundleIdentifier=com.github.Electron
  flags=0x20002(adhoc,linker-signed)  Info.plist=not bound  Sealed Resources=none
```

**알림 권한 기록이 서명에 묶이는 방식**(실측과 추론): `~/Library/Preferences/com.apple.ncprefs.plist`의 앱별 항목에는 `req` 필드가 있다. 값은 코드 요구사항 blob(magic `0xfade0c00`)이다. 정식 서명된 앱 항목의 식은 `opAnd`(6)로 시작하는데, ad-hoc인 `com.github.Electron` 항목은 `opCDHash`(8)로 시작한다. opcode 값은 Apple Security 소스의 `ExprOp` 열거형에서 확인했다 [15]. 저장된 해시는 지금 설치된 dev `Electron.app`의 cdhash와 다르다. 예전 Electron 바이너리가 남긴 기록이라는 뜻이다. (추론) 그렇다면 ad-hoc 앱의 알림 권한 기록은 그 빌드의 cdhash에 묶이고, 다시 빌드할 때마다 cdhash가 바뀐다. 재빌드 후에도 권한이 유지되는지는 확인하지 못했다.

### 1.3 번들 ID와 LaunchServices

- Tasker의 `CFBundleIdentifier`는 `local.tasker.app`이다(빌드본 Info.plist 실측, package.json `build.appId`).
- PR #52177: CI에서 서명만 하고 LaunchServices에 등록하지 않으면 `usernotificationsd`가 번들을 인식하지 못할 때가 있다고 적혀 있다. 그러면 "`UNUserNotificationCenter` denies notification authorization for the whole lifetime of that process; the main-process `Notification` API's `show()` then fails with 'Notifications are not allowed for this application,' the `'show'` event never fires"가 된다. 해결은 `lsregister -f`였다 [10].

### 1.4 권한은 언제 묻는가

- `NotificationPresenterMac` 생성자가 delegate를 지정하고 `requestAuthorizationWithOptions(Alert|Sound|Badge)`를 부른다. 결과는 디버그 로그로만 남고 JS로 전달되지 않는다 [2-b].
- presenter는 처음 필요할 때 만들어진다(`GetNotificationPresenter()`) [2-c]. 이 함수는 `new Notification()` 생성자가 부르고 [2-d], **`Notification.isSupported()`도 부른다** [2-e]. Apple 측 PR 작성자도 리뷰에서 "The `NotificationPresenterMac` constructor is run on-demand when an app creates a notification, which is when permission will be requested."라고 썼다 [7-d].
  - (소스 해석) 앱 시작 때 `isSupported()`를 부르면 시작하자마자 권한 창이 뜬다.
- Apple: 처음 호출할 때만 사용자에게 묻고, 그 뒤 호출은 묻지 않는다. 할 일 앱이라면 "after the person schedules a first task"처럼 맥락이 생겼을 때 물으라고 권한다 [11-a] [11-b].
- Electron에는 권한 상태를 조회하는 API가 없다(`electron.d.ts`의 `Notification` 정적 메서드는 `getHistory`, `handleActivation`(Windows), `isSupported`, `remove`, `removeAll`, `removeGroup`뿐이다) [3-a]. 거부 여부는 `show()` 뒤의 `failed` 이벤트로만 알 수 있다(1.5 참고). 튜토리얼은 사용자 모듈 `macos-notification-state`를 소개하지만 검증하지 않았다 [1-e].
- `ready` 전에 `new Notification()`을 부르면 "Cannot create Notification before app is ready" 예외가 난다 [2-d].

### 1.5 알림이 조용히 안 뜨는 경우

| 상황                                         | 결과                                                                                                                                                    | 근거                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 서명 없음 또는 ad-hoc                        | `failed` 이벤트, 화면에 안 뜸                                                                                                                           | [1-a] [7-c]                       |
| LaunchServices 미등록                        | 그 프로세스가 끝날 때까지 권한 거부, `failed`                                                                                                           | [10]                              |
| 사용자가 거부했거나 설정에서 끔              | `addNotificationRequest` 오류 → `failed` (소스 해석)                                                                                                    | [2-a] `ScheduleNotification`      |
| 집중 모드, 화면 잠김, 디스플레이 미러링·공유 | 화면 표시가 멈출 수 있음. Electron `show` 이벤트는 그래도 발생                                                                                          | [12] [13], 아래 설명              |
| JS `Notification` 객체가 GC됨                | 이벤트가 전달되지 않음, 알림센터에서도 사라질 수 있음                                                                                                   | 4.1 참고                          |
| 아이콘 첨부 생성 실패                        | 42.x에서는 메인 프로세스가 크래시. 45 소스에는 수정이 들어 있음(아이콘 없이 전달)                                                                       | 이슈 #52295, PR #53131 [10] [2-a] |
| 문구가 길 때                                 | 튜토리얼: "notifications are limited to 256 bytes in size and will be truncated". 한글은 글자당 3바이트(UTF-8)라 약 85자. 구 API 시절 문구인지는 미확인 | [1-e]                             |

- `show` 이벤트의 뜻: `addNotificationRequest`가 오류 없이 끝나면 `NotificationDisplayed()`가 불린다 [2-a]. 즉 "OS가 요청을 받았다"는 뜻일 뿐, "사용자가 배너를 봤다"는 뜻이 아니다.
- 앱이 맨 앞에 있을 때도 배너를 띄운다. delegate의 `willPresentNotification`이 `List | Banner | Sound`를 돌려준다 [2-f].
- 디버깅: 환경 변수 `ELECTRON_DEBUG_NOTIFICATIONS`가 있으면 권한 결과·예약·실패가 로그로 찍힌다. 이 변수는 Electron 네이티브 코드가 직접 읽는다 [2-g].

```text
new Notification(opts) ──(처음이면)──▶ presenter 생성 ─▶ requestAuthorization (결과는 로그만)
notification.show()  ─▶ UNNotificationRequest(trigger:nil) ─▶ addNotificationRequest
                                                 ├─ 성공 ─▶ 'show' 이벤트 (=OS가 받음)
                                                 └─ 오류 ─▶ 'failed' 이벤트 (서명·권한·등록 문제)
```

## 2. 예약: Electron에는 예약 API가 없다

### 2.1 확인

- `NotificationConstructorOptions`에는 시각이나 트리거 옵션이 없다 [3-b].
- 소스는 `requestWithIdentifier:content:trigger:nil`로 요청을 만든다. Apple API에서 트리거가 nil이면 즉시 전달이다 [2-a].
- Apple UN 자체에는 OS가 대신 전달해 주는 예약 트리거(`UNCalendarNotificationTrigger`, `UNTimeIntervalNotificationTrigger`)가 있다. Apple 문서는 "If the delivery of the notification occurs when your app isn't running or in the background, the system interacts with the user for you"라고 설명한다 [11-c]. Electron은 이 트리거를 노출하지 않으므로 쓰려면 네이티브 애드온이 필요하다(범위 밖, 서명 조건은 같다).

### 2.2 메인 프로세스 타이머로 할 때의 함정

**(a) 최대 지연.** Node 24 문서: "When `delay` is larger than `2147483647` or less than `1` or `NaN`, the `delay` will be set to `1`." [14-a]. Electron 45.6.2에는 Node 24.23.0이 들어 있다 [16]. 2147483647ms는 약 24.86일이다. 이 Mac의 Node v24.22.1로 잰 결과:

```text
$ node -e "setTimeout(()=>console.log('fired after', Date.now()-t0,'ms'), 2**31)"  (t0 생략)
(node) TimeoutOverflowWarning: 2147483648 does not fit into a 32-bit signed integer.
Timeout duration was set to 1.
fired after 1 ms (requested 2**31 ms)
```

**(b) 잠자기·깨어남.** macOS의 libuv 시계는 `mach_continuous_time()`이다 [14-b]. Apple 문서는 이 시계를 "increments monotonically … including while the system is asleep"이라고 설명한다 [11-d]. libuv가 이 시계로 바꾼 이유는 `mach_absolute_time()`이 잠자기 뒤에 거꾸로 가는 문제였다 [14-c]. 결과는 다음과 같다(소스 해석).

- 잠든 동안은 코드가 돌지 않으므로 정시에 울릴 수 없다. 잠든 사이 마감이 지난 타이머는 깨어난 직후 발화하므로 늦게 울린다.
- `powerMonitor`의 `suspend`·`resume`("Emitted when system is resuming.")과 `unlock-screen` 이벤트로 깨어난 시점을 알 수 있다 [1-f] [3-c].

**(c) 시스템 시계·시간대 변경.** 타이머는 단조 시계 기준이라, 걸어 둔 지연은 벽시계 변경을 따라가지 않는다(소스 해석, [14-b]). 사용자가 시각을 바꾸거나 시간대가 바뀌면(출장, 서머타임) 정시가 어긋난다.

- macOS는 이때 `NSSystemClockDidChange`("posted whenever the system clock is changed")와 `NSSystemTimeZoneDidChange`를 보낸다 [11-e] [11-f]. Electron에서는 `systemPreferences.subscribeLocalNotification(event, cb)`로 로컬 `NSNotificationCenter` 이벤트를 구독할 수 있다 [1-g]. 이 이름으로 실제 전달되는지는 확인하지 못했다.
- (설계 제안) 짧은 주기(예: 30~60초)로 `Date.now()`와 다음 마감을 비교하는 확인 루프를 두면 (b)·(c)·(a)를 한꺼번에 견딘다.

**(d) 타이머가 많을 때.** Node 타이머는 지속시간별 연결 리스트와 이진 힙으로 관리된다. 주석에 따르면 삽입·삭제·만료가 "virtually constant-time"이고, 힙 연산은 최악 O(log n)이다 [14-d]. 할 일 수백 개는 성능 문제가 아니다. 다만 할 일을 수정·삭제·완료할 때마다 해당 타이머를 지워야 하므로, "가장 가까운 마감 하나에만 타이머를 걸고 울릴 때마다 다시 계산"하는 편이 관리하기 쉽다(설계 제안).

**(e) App Nap.** Apple 문서에 따르면 맨 앞이 아니고 보이는 창을 갱신하지 않는 앱은 App Nap 대상이 되고, 그러면 "Timer throttling, which reduces the frequency with which the app's timers are fired"가 적용된다 [11-g]. 그런데 Chromium의 `content::InitializeMac()`이 `NSAppSleepDisabled = YES`를 등록한다. 주석은 "Don't allow the browser process to enter AppNap"이다 [17-a]. 이 함수는 `ContentMain`에서 불린다 [17-b]. Electron 45.6.2의 Chromium은 156.0.8078.129이고 [16], 설치된 `Electron Framework` 바이너리에도 이 문자열이 있다(`strings` 실측). 그래서 메인 프로세스 타이머는 App Nap으로 늦어지지 않을 것으로 보인다. 창 없이 오래 둔 상태에서 잰 값은 없다.

## 3. 앱 수명

### 3.1 지금 코드: 창을 닫으면 앱이 끝난다

- `src/main/index.ts` 107행: `app.on('window-all-closed', () => app.quit())`. 108행의 `activate`에는 창이 없으면 새로 만드는 처리가 이미 있다.
- Electron 문서: 이 이벤트를 구독하면 종료 여부는 앱이 정한다. `Cmd + Q`나 `app.quit()`으로 끄면 이 이벤트 없이 종료된다 [1-h].
- Electron 튜토리얼의 관례는 "macOS apps generally continue running even without any windows open"이고, 예제는 `if (process.platform !== 'darwin') app.quit()`이다 [1-i]. Tasker는 macOS 전용인데 창을 닫으면 프로세스가 끝나고, 그러면 타이머도 함께 사라진다.
- 관련 사실: 창을 닫을 때 렌더러가 `IPC.saveSync`로 저장한다(41행). 메인 프로세스는 현재 load·save만 중계한다. 창 없이 알림을 울리려면 메인이 할 일 데이터를 직접 가지고 있어야 한다(마지막 save로 받은 `Data`나 디스크에서 읽은 데이터).

### 3.2 완전히 꺼졌을 때의 선택지

| 방법                | 동작                                                                                                                                                                                       | 근거·주의                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| 창 없이 Dock에 남기 | `window-all-closed`에서 끄지 않는다. 사용자가 Cmd+Q로 끄면 알림이 없다                                                                                                                     | [1-h] [1-i]                 |
| 로그인 항목         | `app.setLoginItemSettings({ openAtLogin: true })` → macOS에서는 `SMAppService.mainAppService` 등록 [2-h]. Apple: 메인 앱을 등록하면 "the application launches on subsequent logins" [11-h] | 아래 참고                   |
| OS 예약 트리거      | UN 트리거나 launchd 같은 앱 밖 예약                                                                                                                                                        | 네이티브 코드 필요, 범위 밖 |

로그인 항목 세부:

- Electron 44에서 macOS 12 지원이 끝나 구 API와 `openAsHidden`·`wasOpenedAsHidden`·`restoreState`가 없어졌다 [6-b] [5]. 45의 Info.plist `LSMinimumSystemVersion`은 13.0이다(실측). 그래서 로그인 시 창을 숨기려면 `getLoginItemSettings().wasOpenedAtLogin`을 보고 창을 만들지 않아야 한다 [3-d].
- Electron 문서: "your app should be code signed and notarized for login item settings to work reliably … `openAtLogin` may silently fail to take effect." [1-j] [1-d]. ad-hoc인 Tasker에서 되는지는 확인하지 못했다.
- 등록 오류는 로그(`Unable to set login item`)로만 남고 JS에는 오지 않는다 [2-h]. 호출한 뒤 `getLoginItemSettings().status`(`enabled`·`requires-approval`·`not-registered`·`not-found`)를 확인해야 한다 [3-d]. Apple: `requiresApproval`은 "the user needs to take action in System Settings"라는 뜻이다 [11-i].

v3 메뉴 막대 앱과의 관계: Tray에 `app.setActivationPolicy('accessory')`("doesn't appear in the Dock and doesn't have a menu bar")를 더한 형태다 [1-k]. 결국 창 없이 상주하는 프로세스라는 점은 "Dock에 남기"와 같다. v2에서 스케줄러를 창과 떼어 메인에 두면 v3에서도 그대로 쓸 수 있다(설계 제안).

## 4. 클릭과 버튼

### 4.1 클릭 → 앱을 앞으로, 해당 할 일 열기

- 이벤트: `notification.on('click', (event) => …)` [3-e]. 소스에서는 `UNNotificationDefaultActionIdentifier`가 `NotificationClicked()`를 거쳐 `click`으로 이어진다 [2-f]. Apple은 이 액션을 "the user opened the app from the notification interface"라고 설명한다 [11-j].
- 앱이 할 일: 창이 없으면 만들고, 있으면 show와 focus를 한 뒤 IPC로 할 일 id를 렌더러에 보낸다. `app.focus({ steal })`는 "as sparingly as possible"로 쓰라고 되어 있다 [1-l].
- **함정 1: 참조를 잃으면 이벤트가 오지 않는다.** 네이티브 쪽은 JS 객체를 `cppgc::WeakPersistent`로만 잡는다 [2-d]. 문서는 `getHistory()`로 복원한 객체를 두고 "Unlike notifications created with `new Notification()`, … will remain visible in Notification Center when the object is garbage collected"라고 쓴다 [1-b]. 즉 일반 객체는 GC되면 사라진다는 뜻이다. 과거 이슈 #16922 "Notification lifetime is too short"도 같은 문제다 [10]. → 클릭·닫힘·실패까지 `Map<id, Notification>`에 보관해야 한다.
- **함정 2: 앱이 맨 앞일 때 뜬 배너는 클릭해도 `click`이 없다.** 이슈 #51885(Electron 42.1.0)의 보고: 앱이 맨 앞일 때 표시된 배너를 누르면 macOS가 `didReceiveNotificationResponse`를 부르지 않는다. 41.x에서는 됐다. 메인테이너는 "should be a bug that we aim to fix"라고 했지만 보고 양식 미비로 not_planned 종료됐고, 이후 수정 PR은 찾지 못했다 [10]. 45.6.2의 delegate 코드도 보고 당시와 같은 경로다 [2-f].
- **함정 3: 앱이 꺼진 상태에서 알림센터 항목을 누를 때(콜드 스타트).** Apple은 "You must assign your delegate object … before your app finishes launching … might cause you to miss incoming notifications"라고 한다 [11-k]. Electron은 presenter를 만들 때(첫 알림 사용 시점) delegate를 지정한다 [2-b] [7-d]. 대안 경로는 `app`의 `ready` 이벤트다. macOS에서는 `launchInfo`에 앱을 연 `UNNotificationResponse` 정보(`identifier`, `actionIdentifier`, `userText`)가 들어온다 [3-f] [2-i]. `id` 옵션이 곧 `UNNotificationRequest.identifier`이므로 [3-b], 알림 id에 할 일 id를 넣으면 콜드 스타트에서도 할 일을 찾을 수 있다(실측 안 함). `Notification.getHistory()`로 알림센터에 남은 알림에 다시 연결할 수도 있다 [1-b].
- `close` 이벤트: 이 이벤트는 카테고리를 만드는 경우에만 받을 수 있다. 카테고리는 `actions`·`hasReply`·`closeButtonText` 중 하나가 있을 때 만들어지고, 그때 `UNNotificationCategoryOptionCustomDismissAction`도 붙는다 [2-a]. Apple: 닫기 액션은 이 옵션이 있을 때만 오며 "flicking away a notification banner doesn't trigger this action" [11-l].

### 4.2 버튼("완료", "10분 뒤")

- 사용법: `actions: [{ type: 'button', text: '완료' }, { type: 'button', text: '10분 뒤' }]`로 만들고 `on('action', (e) => e.actionIndex)`로 받는다 [3-e] [3-g].
- 소스: 버튼마다 `UNNotificationAction`(id `ACTION_i`)을 `UNNotificationActionOptionNone`으로 만들고, 버튼 문구 조합마다 `UNNotificationCategory`를 동적으로 등록한다 [2-a]. PR 설명에도 "we dynamically declare new notifications actions when necessary"라고 되어 있다 [6]. `foreground` 옵션("causes the app to launch in the foreground")을 쓰지 않으므로 [11-m], 버튼을 눌러도 앱이 앞으로 나오지 않는다(소스 해석). "완료" 같은 버튼에는 오히려 맞는 동작이다.
- 서명·entitlement: 소스에서 버튼·답장용 entitlement를 요구하는 부분은 없다 [2-a]. 알림 자체에 서명이 필요할 뿐이다.
- **문서와 소스가 다르다.** `NotificationAction` 문서의 "Button support on macOS"는 "App is signed"와 함께 "`NSUserNotificationAlertStyle` set to `alert` in the `Info.plist`"를 요구하고, 표에는 "Incompatible with `hasReply`"라고 적혀 있다 [1-m]. 그런데 45.6.2 소스는 이 Info.plist 키를 읽지 않고, 답장과 버튼을 함께 카테고리에 넣는다 [2-a]. 구 API 시절 문구가 남은 것으로 보인다. Tasker 빌드본 Info.plist에는 이 키가 없다(실측). 실제 표시 방식은 재 봐야 한다.
- 집중 모드를 뚫는 "Time Sensitive"(`UNNotificationInterruptionLevel.timeSensitive`, "can break through system controls such as Notification Summary and Focus") [11-n]는 쓸 수 없다. Electron 소스가 `interruptionLevel`을 설정하지 않기 때문이다 [2-a].

## 5. 집중 모드·방해 금지

- macOS 쪽 사실:
  - 집중 모드는 "pause and silence all notifications or allow only certain notifications"이고, Allowed Apps에서 "Allow Some Apps"로 앱을 고르거나 Time Sensitive 알림을 허용할 수 있다 [12].
  - 알림 설정에는 앱별 허용과 스타일(Banners "disappear after a while", Alerts "remain until you dismiss them")이 있다. 전체 설정으로는 디스플레이가 잠들었을 때, 화면이 잠겼을 때, 미러링·공유 중일 때 알림을 멈출지 허용할지 고른다 [13].
- 앱이 할 수 있는 것은 거의 없다. Electron에는 집중 상태 조회 API가 없고(`electron.d.ts`에 없음) `interruptionLevel`도 설정할 수 없다 [2-a]. `show` 이벤트로는 사용자가 실제로 봤는지 알 수 없다(1.5).
- 할 만한 것(설계 제안):
  - 앱 안 안내: 알림 스타일을 "지속(Alerts)"으로 바꾸면 알림이 사라지지 않는다는 것과, 집중 모드의 허용 앱에 Tasker를 넣는 방법을 알려 준다.
  - 앱 안에 "지난/놓친 알림" 목록을 두어 OS 쪽 표시 실패를 보완한다.

## 6. 개발 실행과 빌드본의 차이

- `electron-vite dev`는 `node_modules/electron/dist/Electron.app`을 실행한다. 이 앱의 번들 ID는 `com.github.Electron`이고, 서명은 `adhoc,linker-signed`, `Info.plist=not bound`, `Sealed Resources=none`이다(실측). 빌드본보다도 서명이 약하다.
- 문서: "In unsigned development builds, notifications are not delivered to Notification Center" [1-b]. → **dev에서는 `failed`가 나는 것이 정상일 가능성이 크다.** 알림 표시는 dev에서 테스트할 수 없다고 보고 계획하는 편이 안전하다.
- 권한 기록은 번들 ID 단위라 dev 실행분은 "Electron" 항목으로 남는다. 이 Mac의 알림 설정에는 이미 `com.github.Electron` 항목이 있다(다른 Electron 프로젝트와 공유, 실측).
- 현실적인 테스트 절차(설계 제안):
  1. `npm run dist`로 만든 `release/mac-arm64/Tasker.app`을 지금처럼 `/Applications`에 설치한다.
  2. 같은 증상이 나면 `lsregister -f /Applications/Tasker.app`로 LaunchServices에 등록한다 [10].
  3. 터미널에서 `ELECTRON_DEBUG_NOTIFICATIONS=1 /Applications/Tasker.app/Contents/MacOS/Tasker`로 실행한다. 이 변수는 앱의 `devEnv`(패키지 앱에서 `TASKER_*` 차단)와 상관없이 Electron이 직접 읽는다 [2-g]. 로그에서 "Notification authorization granted: …", "Notification scheduled (…)", "Error scheduling notification (…) …"을 본다 [2-a] [2-b].
  4. ad-hoc으로 안 되면 자체 서명 인증서로 서명해 다시 잰다(아래 "설계에 주는 영향" 1번).
  5. 언제 울릴지 계산하는 부분은 순수 함수로 떼어 vitest에서 가짜 시계로 테스트한다.

---

## 설계에 주는 영향 (spec v2가 정해야 할 것)

1. **서명 방식(가장 먼저, 스파이크로 확인).**
   - (가) ad-hoc 유지: 6장 절차로 알림이 뜨는지부터 잰다.
   - (나) 자체 서명 코드서명 인증서로 서명: Electron CI와 같은 방식이다 [8] [9]. electron-builder는 `security find-identity -v`로 **유효한(신뢰된)** 인증서만 고르므로, 인증서를 키체인에서 신뢰로 설정하거나 빌드 뒤 `codesign`으로 따로 서명해야 할 수 있다 [18]. 이 경우 지정 요구사항이 cdhash가 아니라 인증서 기준이 되므로, 재빌드 후에도 알림 권한 기록이 유지될 가능성이 크다(1.2 추론, 실측 필요). 인증서 개인키는 키체인에만 두고 레포에 넣지 않는다.
   - (다) Apple Developer ID: 유료.
   - v1 원칙인 "로컬 전용"을 깨지 않는 선은 (가) 또는 (나)다.
2. **앱 수명.** 창을 닫아도 종료하지 않도록 v1 동작을 바꿀지, Cmd+Q로 끈 동안 알림이 없다는 것을 사용자에게 어떻게 알릴지 정한다. 로그인 시 자동 실행 옵션을 둘지, 로그인 실행 때 창을 띄울지(`wasOpenedAtLogin`)도 정한다.
3. **스케줄러의 자리와 데이터.** 메인 프로세스에 두고, save IPC를 받을 때와 시작할 때 다시 계산한다. 창이 없을 때도 마지막 데이터로 동작해야 한다.
4. **시각 해석.** `Task.scheduled`(ISODate)와 `Task.time`(문자열)은 시간대 없는 로컬 시각이다(`src/shared/domain/types.ts`). 현재 시스템 시간대로 해석한다는 규칙을 정하고, 시계·시간대 변경과 깨어남(`resume`) 때 다시 계산한다고 명시한다.
5. **늦은 알림 정책.** 잠자기·종료·재부팅으로 정시를 놓쳤을 때 늦게라도 울릴지, 몇 분 이내만 울릴지, 앱 안 "놓친 알림"으로만 보여 줄지 정한다.
6. **"미리" 선택지.** N분 목록(예: 5·10·30분·1시간·1일)을 정한다. 긴 지연은 `setTimeout` 상한(약 24.8일)을 넘지 않도록 "다음 하나만 타이머 + 주기 확인" 구조로 만든다.
7. **권한 요청 시점.** 처음 알림을 설정하는 순간에 묻는다. `new Notification()`·`isSupported()`를 처음 부르는 때가 곧 권한 창이 뜨는 때다. 거부됐을 때(`failed`) 화면에 무엇을 보일지도 정한다.
8. **클릭 동작.** 창을 열고 해당 할 일을 선택한다. 앱이 맨 앞일 때 클릭이 오지 않는 문제(#51885)가 있으므로, 앱이 앞에 있을 때는 OS 알림 대신 앱 안에 표시할지 정한다.
9. **버튼.** "완료"·"10분 뒤"를 넣을지 정한다. 넣으면 카테고리가 생겨 `close`도 받게 된다. 반복 할 일(v2)의 회차를 완료했을 때 다음 회차 알림과 어떻게 이어지는지도 정한다.
10. **알림 id 규칙.** 할 일 id·회차·종류(정시/미리)를 `id`에 넣는다. 그러면 같은 알림이 두 번 뜨는 것을 막고, 할 일을 완료·삭제할 때 `Notification.remove(id)`로 알림센터에서 지우고, 재시작이나 콜드 스타트 때 다시 연결할 수 있다.
11. **실패 기록.** `failed` 이벤트를 로그와 화면 안내로 처리한다.
12. **문구 길이.** 256바이트 제한(한글 약 85자)을 가정하고 제목과 본문을 짧게 쓴다.
13. **확인 방법.** 알림 표시는 dev에서 테스트할 수 없으므로, 빌드본 수동 확인 항목(6장 절차)을 spec의 확인 목록에 넣는다.

## 확인하지 못한 것

- ad-hoc 서명(봉인 리소스 포함)인 Tasker.app에서 권한 요청과 표시가 되는지. 메인테이너는 "안 된다"고 답했지만 근거 테스트는 공개되지 않았다. GUI 실행 금지 조건이라 재지 못했다.
- 자체 서명 인증서가 Tasker에서도 통하는지(근거는 Electron CI뿐), electron-builder가 신뢰 설정 없는 자체 서명 인증서를 고르는지.
- ad-hoc 재빌드로 cdhash가 바뀐 뒤 알림 권한이 유지되는지, 다시 묻는지, 거부되는지.
- 권한 창에 응답하기 전에 첫 `show()`가 불리면 어떻게 되는지.
- 앱을 끌 때 전달된 알림이 알림센터에서 지워지는지. 소스상 presenter 소멸자가 남은 알림 객체를 지우고 [2-j], 각 객체의 소멸자가 알림센터에서 제거하지만 [2-a], 정상 종료 때 이 경로가 실행되는지는 확인하지 못했다. `getHistory` 문서는 재시작 뒤에도 알림이 남아 있는 상황을 전제한다 [1-b].
- 콜드 스타트 클릭 때 `launchInfo`에 응답이 실제로 들어오는지, 앱이 꺼져 있을 때 버튼을 누르면 앱이 실행되는지.
- #51885가 그 뒤 고쳐졌는지(GitHub 이슈·PR 검색으로만 확인).
- 시간대가 바뀌었을 때 메인 프로세스 V8 `Date`의 시간대 캐시가 갱신되는지, `subscribeLocalNotification`으로 `NSSystemClockDidChangeNotification`이 오는지.
- ad-hoc 앱에서 로그인 항목(`SMAppService`)이 등록되는지, 상태가 `requires-approval`로 남는지.
- 256바이트 제한이 UN에서도 유효한지, 버튼이 macOS 26·27 배너에서 어떻게 보이는지.
- 알림 권한을 초기화하는 공식 방법.

## 참고 자료

**[1] Electron 문서 (v45.6.2 태그 원문)**

- [1-a] `docs/api/notification.md` 11–15행: https://github.com/electron/electron/blob/v45.6.2/docs/api/notification.md (웹: https://www.electronjs.org/docs/latest/api/notification)
- [1-b] 같은 문서 `getHistory()` 노트 87–96행 (unsigned dev 빌드, GC 시 알림센터 유지)
- [1-c] `docs/breaking-changes.md` 681–687행 "Behavior Changed: macOS notifications now use `UNNotification` API": https://github.com/electron/electron/blob/v45.6.2/docs/breaking-changes.md
- [1-d] `docs/tutorial/code-signing.md` 79–98행 "macOS APIs that require code signing": https://github.com/electron/electron/blob/v45.6.2/docs/tutorial/code-signing.md
- [1-e] `docs/tutorial/notifications.md` 158–175행 (macOS, 256 bytes, macos-notification-state): https://github.com/electron/electron/blob/v45.6.2/docs/tutorial/notifications.md
- [1-f] `docs/api/power-monitor.md` 11–17행(suspend·resume), 68행(unlock-screen): https://github.com/electron/electron/blob/v45.6.2/docs/api/power-monitor.md
- [1-g] `docs/api/system-preferences.md` 91–106행 `subscribeLocalNotification`: https://github.com/electron/electron/blob/v45.6.2/docs/api/system-preferences.md
- [1-h] `docs/api/app.md` 50–59행 `window-all-closed`: https://github.com/electron/electron/blob/v45.6.2/docs/api/app.md
- [1-i] `docs/tutorial/tutorial-2-first-app.md` 315–335행: https://github.com/electron/electron/blob/v45.6.2/docs/tutorial/tutorial-2-first-app.md
- [1-j] `docs/api/app.md` 1668–1720행 `setLoginItemSettings` (IMPORTANT 노트 1678–1681행)
- [1-k] `docs/api/app.md` 1271–1281행 `setActivationPolicy`
- [1-l] `docs/api/app.md` 629–639행 `app.focus`
- [1-m] `docs/api/structures/notification-action.md` 11행(표), 14–20행(Button support on macOS): https://github.com/electron/electron/blob/v45.6.2/docs/api/structures/notification-action.md

**[2] Electron 소스 (v45.6.2)**

- [2-a] `shell/browser/notifications/mac/cocoa_notification.mm`: 소멸자의 알림센터 제거 33–42행, 버튼·카테고리 65–136행, 아이콘 첨부 nil 처리 138–187행, `trigger:nil` 195–198행, 실패→`failed` 210–227행, 성공→`show` 229–238행. https://github.com/electron/electron/blob/v45.6.2/shell/browser/notifications/mac/cocoa_notification.mm
- [2-b] `shell/browser/notifications/mac/notification_presenter_mac.mm` 42–76행 (delegate 지정, `requestAuthorizationWithOptions`): https://github.com/electron/electron/blob/v45.6.2/shell/browser/notifications/mac/notification_presenter_mac.mm
- [2-c] `shell/browser/electron_browser_client.cc` 1300–1303행 (지연 생성): https://github.com/electron/electron/blob/v45.6.2/shell/browser/electron_browser_client.cc
- [2-d] `shell/browser/api/electron_api_notification.cc` 137행 `WeakPersistent`, 141–145행 생성자, 198행 ready 이전 예외: https://github.com/electron/electron/blob/v45.6.2/shell/browser/api/electron_api_notification.cc
- [2-e] 같은 파일 394–397행 `IsSupported()`
- [2-f] `shell/browser/notifications/mac/notification_center_delegate.mm` 27–36행(포그라운드 표시), 38–83행(응답 처리): https://github.com/electron/electron/blob/v45.6.2/shell/browser/notifications/mac/notification_center_delegate.mm
- [2-g] `shell/browser/notifications/notification.cc` 13–14행 `ELECTRON_DEBUG_NOTIFICATIONS`: https://github.com/electron/electron/blob/v45.6.2/shell/browser/notifications/notification.cc
- [2-h] `shell/common/platform_util_mac.mm` 63–82행, 197–224행 (`SMAppService`, 오류는 로그만): https://github.com/electron/electron/blob/v45.6.2/shell/common/platform_util_mac.mm
- [2-i] `shell/browser/mac/electron_application_delegate.mm` 23–45행, 73–97행 (`launchInfo`): https://github.com/electron/electron/blob/v45.6.2/shell/browser/mac/electron_application_delegate.mm
- [2-j] `shell/browser/notifications/notification_presenter.cc` 16–19행: https://github.com/electron/electron/blob/v45.6.2/shell/browser/notifications/notification_presenter.cc

**[3] 설치본 타입 정의** `node_modules/electron/electron.d.ts` (45.6.2)

- [3-a] `class Notification` 11038–11405행 (정적 메서드 11246–11290행)
- [3-b] `NotificationConstructorOptions` 23785–23891행 (`id` 23786–23795행)
- [3-c] `PowerMonitor` 11572행~ (`resume`, `suspend` 11702행)
- [3-d] `LoginItemSettings` 23362–23389행, `Settings` 24912–24956행
- [3-e] `click` 11095행, `action` 11042–11090행, `failed` 11124행
- [3-f] `app` `ready` 이벤트 `launchInfo` 750–766행, `NotificationResponse` 11428–11452행
- [3-g] `NotificationActionEventParams` 23764–23775행

**[5] Electron 42 릴리스 블로그** https://www.electronjs.org/blog/electron-42-0#behavior-changed-macos-notifications-now-use-unnotification-api

**[6] PR**

- [6] #47817 https://github.com/electron/electron/pull/47817
- [6-b] #52351 "chore!: remove deprecated macOS login item API" https://github.com/electron/electron/pull/52351

**[7] PR #47817 리뷰·댓글**

- [7-a] https://github.com/electron/electron/pull/47817#issuecomment-3237467574
- [7-b] https://github.com/electron/electron/pull/47817#discussion_r2887068289
- [7-c] https://github.com/electron/electron/pull/47817#discussion_r2887167181
- [7-d] https://github.com/electron/electron/pull/47817#discussion_r2310464627

**[8] Electron CI 서명 단계** `.github/workflows/pipeline-segment-electron-test.yml` 334–354행: https://github.com/electron/electron/blob/v45.6.2/.github/workflows/pipeline-segment-electron-test.yml

**[9] 자체 서명 인증서 스크립트** https://github.com/electron/electron/blob/v45.6.2/script/codesign/generate-identity.sh , https://github.com/electron/electron/blob/v45.6.2/script/codesign/codesign.cnf

**[10] Electron 이슈·PR**

- #52177 LaunchServices 등록: https://github.com/electron/electron/pull/52177
- #51885 포그라운드 배너 클릭: https://github.com/electron/electron/issues/51885
- #52295 아이콘 첨부 실패 크래시: https://github.com/electron/electron/issues/52295 , 수정 #53131: https://github.com/electron/electron/pull/53131
- #16922 알림 객체 수명: https://github.com/electron/electron/issues/16922
- #51559 `failed` 문서 갱신: https://github.com/electron/electron/pull/51559

**[11] Apple 개발자 문서**

- [11-a] requestAuthorization(options:completionHandler:): https://developer.apple.com/documentation/usernotifications/unusernotificationcenter/requestauthorization(options:completionhandler:)
- [11-b] Asking permission to use notifications: https://developer.apple.com/documentation/usernotifications/asking-permission-to-use-notifications
- [11-c] Scheduling a notification locally from your app: https://developer.apple.com/documentation/usernotifications/scheduling-a-notification-locally-from-your-app
- [11-d] mach_continuous_time: https://developer.apple.com/documentation/kernel/1646199-mach_continuous_time
- [11-e] NSSystemClockDidChange: https://developer.apple.com/documentation/foundation/nsnotification/name-swift.struct/nssystemclockdidchange
- [11-f] NSSystemTimeZoneDidChange: https://developer.apple.com/documentation/foundation/nsnotification/name-swift.struct/nssystemtimezonedidchange
- [11-g] Energy Efficiency Guide for Mac Apps — App Nap: https://developer.apple.com/library/archive/documentation/Performance/Conceptual/power_efficiency_guidelines_osx/AppNap.html
- [11-h] SMAppService.register(): https://developer.apple.com/documentation/servicemanagement/smappservice/register()
- [11-i] SMAppService.Status.requiresApproval: https://developer.apple.com/documentation/servicemanagement/smappservice/status-swift.enum/requiresapproval
- [11-j] UNNotificationDefaultActionIdentifier: https://developer.apple.com/documentation/usernotifications/unnotificationdefaultactionidentifier
- [11-k] UNUserNotificationCenterDelegate: https://developer.apple.com/documentation/usernotifications/unusernotificationcenterdelegate
- [11-l] UNNotificationDismissActionIdentifier: https://developer.apple.com/documentation/usernotifications/unnotificationdismissactionidentifier
- [11-m] UNNotificationActionOptions: https://developer.apple.com/documentation/usernotifications/unnotificationactionoptions
- [11-n] UNNotificationInterruptionLevel.timeSensitive: https://developer.apple.com/documentation/usernotifications/unnotificationinterruptionlevel/timesensitive

**[12] Apple 지원 — Set up a Focus on Mac (macOS 27 기준 페이지)** https://support.apple.com/guide/mac-help/set-up-a-focus-to-stay-on-task-mchl613dc43f/mac

**[13] Apple 지원 — Notifications settings on Mac (macOS 27 기준 페이지)** https://support.apple.com/guide/mac-help/change-notifications-settings-mh40583/mac

**[14] Node.js·libuv 소스**

- [14-a] Node v24.23.0 `doc/api/timers.md` 274–280행: https://github.com/nodejs/node/blob/v24.23.0/doc/api/timers.md
- [14-b] Node v24.23.0 `deps/uv/src/unix/darwin.c` 60–63행 `uv__hrtime`: https://github.com/nodejs/node/blob/v24.23.0/deps/uv/src/unix/darwin.c
- [14-c] libuv PR #2894 "darwin: use mach_continuous_time() when available", 이슈 #2891: https://github.com/libuv/libuv/pull/2894 , https://github.com/libuv/libuv/issues/2891
- [14-d] Node v24.23.0 `lib/internal/timers.js` 머리 주석: https://github.com/nodejs/node/blob/v24.23.0/lib/internal/timers.js

**[15] Apple Security 소스 `requirement.h` `enum ExprOp`** https://github.com/apple-oss-distributions/Security/blob/main/OSX/libsecurity_codesigning/lib/requirement.h

**[16] Electron 릴리스 목록 (버전별 날짜·Node·Chromium)** https://releases.electronjs.org/releases.json (45.6.2: 2026-12-08, Node 24.23.0, Chromium 156.0.8078.129 / 42.0.0: 2026-05-05)

**[17] Chromium 소스 (156.0.8078.129)**

- [17-a] `content/app/mac_init.mm`: https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.129/content/app/mac_init.mm
- [17-b] `content/app/content_main.cc` 288행: https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.129/content/app/content_main.cc

**[18] electron-builder 26.18.0 (설치본)** `node_modules/app-builder-lib/out/codeSign/macCodeSign.js` 185–264행 (`find-identity -v`, Apple 외 인증서 대체 선택)

**이 Mac에서 잰 값 (읽기 전용)**: `sw_vers`; `codesign -dv --verbose=2`, `codesign -dvvv`, `codesign -d -r-`, `codesign --verify --deep --strict`, `spctl -a -vv` (`/Applications/Tasker.app`, `release/mac-arm64/Tasker.app`, `node_modules/electron/dist/Electron.app`); `PlistBuddy`로 Info.plist 키 확인; `defaults read com.apple.ncprefs`(번들 ID·`req` 앞부분만 확인); `strings`로 `Electron Framework`에서 `NSAppSleepDisabled` 확인; `node -e` setTimeout 2^31 측정.

## 실측 결과 (2026-12-09, 사용자 화면 확인 포함)

v2 그릴링 중 `prototype/notification` 브랜치에서 짧게 테스트했다. 테스트 코드는 `Tasker --notify-test`로 실행하면 창 없이 알림 하나를 띄우는 것이었고, 테스트 뒤 지웠다.

| 서명                                                                      | 결과                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ad-hoc (`identity: "-"`, 지금 빌드)                                       | 화면에 아무것도 뜨지 않았고 허용 창도 없었다(사용자 확인). `--enable-logging=stderr`로 본 Electron 로그: `Error requesting notification authorization: Notifications are not allowed for this application`. 그런데도 `Notification scheduled`·`Notification displayed`가 찍히고 `show` 이벤트가 온다. **앱은 알림이 실패한 것을 알 수 없다.** macOS 알림 설정에 Tasker 항목도 생기지 않았다 |
| 자체 서명 인증서(키체인 접근에서 만든 "코드 서명" 인증서, 신뢰 설정 없음) | 서명 단계에서 막혔다. `codesign`이 키에 접근할 때마다 키체인 허용 창이 떠야 하고, 누르지 않으면 `errSecInternalComponent`로 실패한다. 작은 실행 파일도 허용 창을 누른 순간에만 서명됐다. 그래서 알림이 뜨는지는 재지 못했다                                                                                                                                                                 |

**결정:** 알림은 v2에서 빼고 이후 검토로 넘긴다. 다시 볼 때는 (1) 빌드할 때마다 키체인 허용 창을 누르거나 "항상 허용"을 줄지(보안 부담), (2) 유료 Apple Developer ID로 갈지부터 정한다.
