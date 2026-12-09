---
status: accepted
date: 2026-12-09
---

# macOS 앱을 Electron + React 웹 UI(Astryx)로 만든다

혼자 쓰는 macOS 앱이지만, UI는 SwiftUI나 AppKit이 아니라 Electron 안에서 도는 React 웹 화면으로 만든다. 디자인 시스템으로 고른 Meta Astryx(`@astryxdesign/core`)가 React 19 + StyleX 기반의 웹 전용 라이브러리라서 웹뷰가 반드시 필요하다. 웹뷰 방식 중에서 Electron을 고른 이유는 두 가지다. Rust를 설치하지 않고 바로 시작할 수 있고, Astryx가 테스트되는 엔진과 같은 Chromium을 쓰기 때문이다.

## Considered Options

- **Tauri**: 앱이 가볍다. 하지만 Rust 툴체인 설치와 첫 빌드에 시간이 들고, macOS에서는 WebKit으로 화면을 그려서 Astryx가 제대로 보이는지 따로 확인해야 한다.
- **SwiftUI**: 진짜 네이티브 UI다. 하지만 Astryx를 쓸 수 없고, 화면을 전부 처음부터 만들어야 한다.

## Consequences

- 앱 용량이 100MB를 넘고, 메모리도 네이티브 앱보다 많이 쓴다. 혼자 쓰는 로컬 앱이라 감수한다.
- Astryx는 1.0 이전 베타(0.7.x)라서 버전을 고정해서 쓴다.
- 저장과 OS 기능에 접근하는 코드를 모듈 하나로 모아 둔다. 그러면 나중에 Tauri로 옮길 때 화면 코드는 그대로 쓸 수 있다.
