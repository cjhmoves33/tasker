# Issue tracker: GitHub

할 일과 진행 상황은 GitHub(`cjhmoves33/tasker`)의 마일스톤과 이슈에 둔다. 명세, ADR, 용어집, 모듈 설계, 조사처럼 코드와 함께 바뀌는 문서는 저장소의 `docs/`에 두고 이슈와 마일스톤에서 링크한다. 2026-12-13 전의 v2·v3 티켓은 `.scratch/<버전>/issues/`에 기록으로 남아 있고, 끝나지 않은 v3 티켓은 이슈로 옮겼다(파일에 이슈 번호를 적어 둠).

`gh`로 다룬다. Claude Code 샌드박스에서 `gh`는 예외라서 단독 명령으로 쓴다(`gh … | jq`처럼 이으면 샌드박스 안에서 돌아 인증서 확인에 실패한다. 걸러 볼 때는 `--jq`를 쓴다).

## Conventions

- **마일스톤:** 일의 성격에 맞게 유연하게 정한다. 버전 하나(v4), 기능 하나, 정비 하나가 모두 마일스톤이 될 수 있다. 제목은 짧게, 설명에는 목표, 순서, 알아 둘 것, 명세 링크를 적는다. 다음 세션이 이어받을 내용(전에는 `kickoff.md`·`wrap-up.md`에 쓰던 것)도 마일스톤 설명에 둔다. 설명에는 수정 기록이 남지 않으므로, 정한 것이 바뀐 이유는 이슈 댓글이나 PR에 적는다.
- **명세:** `docs/spec-<버전>.md`처럼 저장소에 두고 마일스톤 설명에서 링크한다. 길고 코드와 함께 바뀌기 때문이다.
- **티켓:** 이슈 하나. 해당 마일스톤에 넣고 상태 라벨(`triage-labels.md`)을 단다. 본문에는 무엇을 만드는지, 완료 조건(체크리스트), 막는 이슈(`Blocked by: #n`), 참고 문서를 적는다.
- **사람이 확인할 것:** 이슈 본문의 체크리스트로 둔다. 확인 여정(`pnpm verify`)이 이미 보는 것과 사람이 볼 것을 나눠 적는다.
- **끝낸 티켓:** PR 본문에 `Closes #n`을 적어 병합 때 닫히게 하거나, main에 바로 커밋했으면 커밋 해시를 댓글로 남기고 닫는다. 마일스톤의 마지막 이슈가 닫히면 사용자에게 확인받고 마일스톤을 닫는다.
- **경과와 결정:** 이슈 댓글로 남긴다.
- 마일스톤과 이슈는 사용자와 정한 뒤 만든다.

## When a skill says "publish to the issue tracker"

- 명세면 `docs/spec-<…>.md`를 만들거나 고치고, 마일스톤 설명에 링크한다(마일스톤이 없으면 사용자와 정해 만든다).
- 티켓이면 `gh issue create --title … --body-file … --label <상태> --milestone "<마일스톤 제목>"`.

## When a skill says "fetch the relevant ticket"

`gh issue view <번호> --comments`로 읽는다. 마일스톤 설명은 `gh api repos/cjhmoves33/tasker/milestones/<번호> --jq .description`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a tracking issue with one **child** issue per question.

- **Map**: 추적 이슈 하나. 본문에 Notes / Decisions-so-far / Fog를 둔다. 같은 마일스톤에 넣는다.
- **Child ticket**: 이슈 하나, 본문에 질문. 본문 첫 줄에 `Type: research`(또는 `prototype`·`grilling`·`task`)를 적는다.
- **Blocking**: 본문의 `Blocked by: #n, #n` 줄. 적힌 이슈가 모두 닫혀야 풀린다.
- **Frontier**: 마일스톤의 열린 이슈 가운데 막히지 않고 담당자가 없는 것. 번호가 작은 것부터.
- **Claim**: 시작하기 전에 자기를 담당자로 단다(`gh issue edit <번호> --add-assignee @me`).
- **Resolve**: 답을 `## Answer` 댓글로 남기고 이슈를 닫은 뒤, 추적 이슈의 Decisions-so-far에 요지와 링크를 더한다.
