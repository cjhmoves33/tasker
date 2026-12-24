---
name: install-app
description: 지금 코드로 Tasker를 빌드해 /Applications/Tasker.app을 바꾸고, 지난 설치 뒤 병합된 변경과 사람이 볼 것을 보여 준다. 쓰던 앱은 끄고 사본을 남긴다. 사용자가 /install-app으로 부를 때만 쓴다.
disable-model-invocation: true
---

# install-app

사용자가 매일 쓰는 설치본을 바꾸는 일이라 사용자가 부를 때만 한다. 데이터(`~/Library/Application Support/Tasker`)는 건드리지 않는다. 데이터 형식이 바뀌는 버전이면 새 앱이 처음 켜질 때 옮기고 사본을 남긴다(저장 모듈).

## 순서

1. **무엇을 빌드하는지 정한다.** `git status --short`와 `git log -1 --oneline`을 본다. 커밋하지 않은 변경이 있으면 그 변경까지 설치본에 들어간다고 말하고, 그대로 할지 묻는다.
2. **이번에 바뀌는 것을 읽는다.** `pnpm since-install`을 단독으로 돌리면 지난 설치 뒤 병합된 PR, 그 PR이 닫은 이슈, 이슈마다 남은 완료 조건이 나온다. 지난 커밋은 쓰던 앱에 적혀 있으므로 앱을 바꾸기 전에 한다.
   - "지금 코드에 없는 병합된 PR"이 나오면 main에 맞춘 뒤 설치할지 묻는다. 맞췄으면 1단계부터 다시 한다.
   - 완료 조건마다 사람만 확인할 수 있는지 가린다. 드라이버가 닿지 않는 것(`.claude/skills/verify-tasker/SKILL.md`의 "닿지 않는 것"), 다른 앱과 이어지는 것, 써 봐야 아는 느낌이 그렇다. 애매하면 넣는다.
   - 고른 것이 있으면 그 번호로 다시 돌린다(`pnpm since-install 119-6 121-4`). 고른 조건과 전·후 사진이 이슈별로 `release/since-install.html`에 담긴다.
3. **패키지를 맞추고 검사한다.** `pnpm install --frozen-lockfile`을 단독으로 돌린 뒤 `pnpm check`. 패키지가 잠금 파일보다 오래되면 `patches/`의 수정이 빠진 채 빌드된다. 하나라도 실패하면 설치하지 않는다.
4. **빌드한다.** `pnpm dist`. 결과는 `release/mac-arm64/Tasker.app`이다.
5. **쓰던 앱을 끈다.** 켜져 있으면(`pgrep -x Tasker`) `osascript -e 'tell application id "local.tasker.app" to quit'`로 끄고, 프로세스가 사라질 때까지 10초 기다린다. 끄면서 남은 저장을 마친다. 10초 안에 꺼지지 않으면 강제로 끄지 말고 사용자에게 알린다. 켜져 있었는지 기억해 둔다.
6. **바꾼다.** 쓰던 앱은 지우지 않고 옮겨 둔다. 빌드한 앱은 복사하지 않고 옮긴다. 복사하면 Spotlight에 Tasker가 두 개 나온다.
   ```bash
   B=release/installed-backup/Tasker-$(date +%Y%m%d-%H%M).app
   mkdir -p release/installed-backup
   # 옛 앱을 옮기지 못했는데 이어 가면 새 앱이 옛 앱 폴더 안에 들어간다.
   [ ! -d /Applications/Tasker.app ] || mv /Applications/Tasker.app "$B" &&
     mv release/mac-arm64/Tasker.app /Applications/Tasker.app
   ```
7. **확인한다.** `codesign -dv /Applications/Tasker.app 2>&1 | grep -E 'Identifier|Signature'`가 `Identifier=local.tasker.app`, `Signature=adhoc`인지 본다. `plutil -extract TaskerCommit raw /Applications/Tasker.app/Contents/Info.plist`가 빌드한 커밋인지 본다. 끝의 `-dirty`는 커밋하지 않은 변경이 들어갔다는 뜻이다. 5단계에서 켜져 있었으면 `open /Applications/Tasker.app`으로 다시 켠다.
8. **보고한다.** 빌드한 커밋(커밋하지 않은 변경이 들어갔으면 그것도), 사본 경로, 2단계의 PR과 이슈 목록, 이슈마다 고른 완료 조건, 페이지 링크를 알린다. 페이지는 `open release/since-install.html`로 연다.

## 되돌리기

새 앱에 문제가 있으면 5단계처럼 끄고, `/Applications/Tasker.app`을 지운 뒤 사본을 `mv`로 제자리에 돌려놓는다. 데이터 형식이 바뀐 버전이었으면 옛 앱이 새 형식을 읽지 못하므로, 데이터 폴더의 옮기기 전 사본(`data.v<n>.json`)으로 바꿀지 사용자에게 묻는다.

## 함정

- 로그인할 때 자동 실행은 `/Applications/Tasker.app` 경로로 등록돼 있다. 다른 경로에 설치하지 않는다.
- `release/installed-backup/`은 git이 무시한다(`release/`). 오래된 사본은 사용자가 정리한다.
