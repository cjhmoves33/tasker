---
status: accepted
date: 2026-12-13
---

# 패키지 매니저를 npm에서 pnpm으로 바꾼다

v1은 npm을 골랐다([spec-v1](../spec-v1.md) 6장). 이 컴퓨터의 Node는 pnpm이 설치한 것이라서 npm과 npx가 없고, 에이전트가 설치·테스트·빌드를 하나도 돌릴 수 없었다. pnpm으로 바꾸고 버전을 `package.json`의 `packageManager`에 고정한다. 같은 버전을 pnpm이 알아서 받아 쓰므로, 에이전트와 사람이 같은 도구로 같은 결과를 얻는다.

## Considered Options

- **npm을 따로 설치한다**: 바꿀 것이 가장 적다. 하지만 npm은 `devEngines`로 버전이 맞는지 확인만 하고 맞는 버전을 받아 오지 않는다. 나온 지 얼마 안 된 버전을 받지 않는 설정(`min-release-age`)도 기본으로 꺼져 있다.
- **Bun**: 저장소마다 버전을 고정하는 방법이 없다. electron-builder는 Bun의 의존성 목록을 읽지 못해 폴더를 훑어서 모은다.
- **Yarn 4**: 버전 고정에 필요한 Corepack이 Node 25부터 함께 배포되지 않는다. Electron은 PnP를 쓰지 못해 `nodeLinker: node-modules`로 바꿔야 한다.

## Consequences

- 나온 지 하루가 안 된 버전은 받지 않는다(pnpm 11부터 `minimumReleaseAge` 기본값 1일).
- 의존성의 설치 스크립트는 기본으로 막힌다. 새 의존성에 설치 스크립트가 있으면 설치가 실패하므로, 스크립트가 하는 일을 읽고 `pnpm-workspace.yaml`의 `allowBuilds`에 허용 여부와 이유를 적는다.
- `package.json`에 적지 않은 패키지는 import할 수 없다. 다른 패키지가 딸려 받은 것을 우연히 가져다 쓰는 실수를 설치 단계에서 막는다.
- Electron 42부터는 설치할 때 실행 파일을 받지 않는다. electron-vite 6.0은 실행 파일이 없으면 받지 않고 실패하므로, 루트의 `postinstall`이 `install-electron`을 실행한다.
- 지난 명세·티켓·조사 문서의 `npm` 명령은 그때의 기록이라 고치지 않는다. 계속 따라 하는 절차(spec-v2의 공휴일 목록 올리기)만 pnpm 명령으로 바꿨다.
