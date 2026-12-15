---
date: 2026-12-09
---

# 알림은 넣지 않는다

정시 알림과 사전 알림은 v2 후보였지만 넣지 않았다. 앱은 개발자 인증서 없이 ad-hoc 서명(`identity: "-"`)으로 빌드하는데, macOS는 ad-hoc 서명 앱의 알림 권한 요청을 허용 창도 띄우지 않고 거절했다. 그런데도 Electron은 알림을 띄운 것처럼 이벤트를 보내서, 앱은 실패를 알 수 없다. 자체 서명 인증서로 서명해 보니 서명할 때마다 키체인 허용 창을 눌러야 했다(2026-12-09 실측, [조사](https://github.com/cjhmoves33/tasker/blob/bd9f357/docs/research/macos-notifications.md)).

## Considered Options

- **키체인에서 서명 키에 "항상 허용"을 준다**: 빌드가 막히지 않는다. 하지만 키를 묻지 않고 쓰게 되어 보안 부담이 생긴다.
- **유료 Apple Developer ID로 서명한다**: 알림 권한을 받을 수 있다. 돈이 든다.

## Consequences

- Dock 아이콘 배지도 알림 권한이 있어야 해서 쓰지 않는다. 남은 할 일 수는 메뉴 막대 아이콘 옆 글자로 보인다.
