# Issue tracker: GitHub

할 일과 진행 상황, 요구 사항은 GitHub(`cjhmoves33/tasker`)의 마일스톤과 이슈에 둔다. 저장소에는 명세·조사·티켓 파일을 두지 않고, 되돌리기 어려운 결정(`docs/adr/`)과 용어집(`GLOSSARY.md`)만 두어 이슈와 마일스톤에서 링크한다.

## Conventions

- **마일스톤:** 일의 성격에 맞게 유연하게 정한다. 버전 하나(v4), 기능 하나, 정비 하나가 모두 마일스톤이 될 수 있다. 제목은 짧게, 설명에는 목표, 요구 사항(명세), 순서, 알아 둘 것을 적는다. 다음 세션이 이어받을 내용도 마일스톤 설명에 둔다. 설명에는 수정 기록이 남지 않으므로, 정한 것이 바뀐 이유는 이슈 댓글이나 PR에 적는다.
- **요구 사항:** 버전·기능 전체의 것은 마일스톤 설명에, 티켓 하나의 것은 이슈 본문에 둔다. 조사 결과와 경과는 그 일의 이슈 댓글로 남기고, 거기서 정한 것은 ADR로 둔다.
- **티켓:** 이슈 하나. 해당 마일스톤에 넣고 상태 라벨 하나를 단다. 본문에는 무엇을 만드는지, 완료 조건(체크리스트), 막는 이슈(`Blocked by: #n`), 참고 문서를 적는다.
- **사람이 확인할 것:** 이슈 본문의 체크리스트로 둔다. 시나리오(`pnpm verify`)가 이미 보는 것과 사람이 볼 것을 나눠 적는다.
- **끝낸 티켓:** PR 본문에 `Closes #n`을 적어 병합 때 닫히게 한다(main은 PR로만 바뀐다). 마일스톤의 마지막 이슈가 닫히면 사용자에게 확인받고 마일스톤을 닫는다.

## When a skill says "publish to the issue tracker"

명세는 위 "요구 사항"대로 마일스톤 설명에 쓰고, 티켓은 `gh issue create --title … --body-file … --label <상태> --milestone "<마일스톤 제목>"`로 만든다.

## When a skill says "fetch the relevant ticket"

`gh issue view <번호> --comments`로 읽는다. 마일스톤 설명은 `gh api repos/cjhmoves33/tasker/milestones/<번호> --jq .description`.
