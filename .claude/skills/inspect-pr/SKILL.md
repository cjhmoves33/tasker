---
name: inspect-pr
description: PR을 병합하기 전에 그 코드를 쓰지 않은 에이전트가 main과 PR에서 같은 동작을 돌려 보고, 결과를 PR 댓글과 커밋 상태 `검수`로 남긴다. /review-pr이 끝에 이어서 한다. 검수만 할 때는 /inspect-pr <PR 번호>로 부른다.
disable-model-invocation: true
---

# inspect-pr

판정은 앱을 돌려 본 증거로만 낸다. 이슈 본문과 diff는 무엇을 해 볼지 고르는 데만 쓴다. 이 세션이 그 PR을 만들었으면 멈추고, 새 세션에서 부르라고 알린다. 그 PR을 리뷰하며 지적을 고친 세션은 이어서 해도 된다. 판정은 이 대화를 받지 않은 검수 에이전트가 한다.

## 판정

| 상황                                                                | 판정       | 커밋 상태 `검수` |
| ------------------------------------------------------------------- | ---------- | ---------------- |
| 바뀔 것은 바뀌고 나머지는 main과 같으며, 이슈가 요구한 것을 다 했다 | PASS       | success          |
| PASS와 같고, main에도 있던 결함을 찾았다                            | PASS+NOTES | success          |
| main보다 나빠졌거나, 이슈가 요구한 것을 다 하지 않았다              | FAIL       | failure          |
| 앱이 뜨지 않는 등 확인하지 못했다                                   | 확인 못 함 | 남기지 않는다    |

## 순서

1. **PR을 읽는다.** `gh pr view <번호> --json headRefOid,author,closingIssuesReferences`로 마지막 커밋(`<head>`), 작성자, 닫는 이슈만 읽는다. 닫는 이슈가 없고 Dependabot PR(`app/dependabot`)도 아니면 사용자에게 이슈 번호를 묻는다. 이어서 `git fetch origin main pull/<번호>/head`.
2. **main에 맞춰져 있는지 본다.** `git merge-base --is-ancestor origin/main <head>`가 실패하면 검수하지 않는다. 맞추면 커밋이 바뀌어 결과가 사라지기 때문이다. `git log --format=%an origin/main..<head>`가 `dependabot[bot]`뿐이면 `gh pr comment <번호> --body "@dependabot rebase"`를 단다. 다른 이름이 있으면 Dependabot이 리베이스하지 않으므로 `gh pr update-branch <번호>`로 합치고, 새 커밋에는 `시나리오`와 `리뷰`를 다시 남겨야 한다고 사용자에게 알린다.
3. **앱 코드가 바뀌었는지 본다.** 저장소 루트에서 돌린다. 앱 코드의 범위는 `scripts/verify-gate.mjs`의 `APP_PATHS`다.
   ```bash
   git diff -z --name-only --no-renames origin/main...<head> | node --input-type=module -e 'import { readFileSync } from "node:fs"; import { appChanged } from "./scripts/verify-gate.mjs"; console.log(appChanged(readFileSync(0, "utf8").split("\0").filter(Boolean)) ? "앱 코드 바뀜" : "앱 코드 그대로")'
   ```
   "앱 코드 그대로"면 앱을 켜지 않고 PASS로 정해 6단계로 간다.
4. **검수 에이전트를 띄운다.** `mkdir -p "$TMPDIR/inspect-pr-<번호>"`로 넘길 폴더를 만든다. Agent 도구로 `subagent_type: "general-purpose"`, `isolation: "worktree"`를 주고, 모델과 effort는 `~/.claude/rules/pstack-models.md`의 `swarm workers` 줄(없으면 opus, high)을 따른다. 지시문은 아래 양식에 값만 채운다. PR 설명, 커밋 메시지, 리뷰에서 안 것을 덧붙이면 작성자의 결론이 판정에 섞인다.

   ```text
   PR 하나를 검수한다. 앱을 main 쪽과 PR 쪽에서 같은 입력으로 돌려 보고, PR이 main보다 나빠지지 않았고 이슈가 요구한 것을 했는지 증거로 판정한다.

   - main 쪽 커밋: <base(origin/main)>
   - PR 쪽 커밋: <head>
   - 요구 사항: `gh issue view <이슈 번호> --json title,body`의 본문 (Dependabot PR이면 "바뀐 패키지가 닿는 기능이 main과 같게 동작한다")
   - 바뀐 코드: `git diff <base> <head>`
   - 판정 기준: <이 스킬 폴더의 절대 경로>/SKILL.md의 "판정" 표
   - 넘길 폴더: <넘길 폴더의 절대 경로>

   1. `.claude/skills/verify-tasker/SKILL.md`를 읽는다. 앱은 그 드라이버로 돌린다.
   2. 해 볼 동작을 고른다. 이슈 요구 사항마다 하나 이상, 그리고 바뀐 코드가 닿는 둘레의 동작이다.
   3. `git switch -q --detach <base>`, `pnpm install --frozen-lockfile`, `pnpm build` 뒤 동작마다 드라이버로 `out/inspect/main/<동작>`에 증거를 남긴다. 드라이버는 하나씩 돌린다. 이어서 `<head>`에서 같은 단계와 설정으로 `out/inspect/pr/<동작>`에 남긴다. PR이 표본 데이터(`scripts/capture/seed*.json`)를 바꿨으면 `git show <head>:<그 파일> > <넘길 폴더>/<파일 이름>`으로 꺼내 양쪽 모두 `--seed=`로 준다. 화면이 없는 변경(스크립트, 훅)은 그 명령을 양쪽에서 돌린다.
   4. 찍은 PNG를 모두 Read로 열고, 저장된 데이터 `out/inspect/<main|pr>/<동작>/data/data.json`을 양쪽에서 견준다.
   5. 판정하고, 보고에 쓰는 PNG를 넘길 폴더에 `<동작>-main.png`, `<동작>-pr.png`로 복사한다. 이 작업 폴더는 끝나면 지워질 수 있다.

   판정의 근거는 이슈 본문, diff, 실행한 증거뿐이다. PR 설명·제목과 커밋 메시지(`gh pr view`, `git log`)는 보지 않는다. GitHub에는 아무것도 남기지 않는다.

   보고:
   판정: PASS | PASS+NOTES | FAIL | 확인 못 함(이유)
   동작마다: 입력 단계, main 결과, PR 결과, 증거 파일
   이슈 요구 사항마다: 했는지와 그 증거
   NOTES: main에도 있던 결함
   ```

5. **증거를 확인한다.** 보고가 든 PNG를 모두 Read로 연다. main과 PR의 사진이 `cmp`로 같은 쌍은 한 장만 열고, 올릴 때도 한 장만 올려 같다고 적는다. 증거가 빠졌거나 판정과 맞지 않으면 남기지 않고 사용자에게 알린다.
6. **남긴다.** 확인 못 함이면 아무것도 남기지 않고 이유를 사용자에게 알린다.
   1. `gh pr view <번호> --json headRefOid`로 마지막 커밋이 `<head>` 그대로인지 본다. 바뀌었으면 남기지 않고 새 세션에서 다시 부르라고 알린다.
   2. 사진이 있으면 저장소 루트에서 `scripts/pr-shots.sh <번호> <png…>`로 올린다.
   3. 넘길 폴더에 `comment.md`를 아래 양식으로 쓰고 `gh pr comment <번호> --body-file <넘길 폴더>/comment.md`로 단다. 출력이 댓글 주소다.
   4. `gh api repos/cjhmoves33/tasker/statuses/<head> -f state=<success|failure> -f context=검수 -f "description=<판정>: <한 줄>" -f "target_url=<댓글 주소>"`로 커밋 상태를 남긴다. description은 140자를 넘지 않는다. 사용자가 허락한다. 이 꼴 그대로 쓴다. `repos/{owner}/{repo}`와 따옴표 없는 주소로 돌리면 샌드박스 안에서 돌아 인증서 오류로 실패했다.
7. **마친다.**
   - PASS, PASS+NOTES: `gh pr merge <번호> --merge`를 실행하고 사용자가 허락한다. NOTES의 결함은 이슈로 만들지 사용자에게 묻는다.
   - FAIL: 이 세션이 `review-pr`의 5~7단계로 고치고, 새 검수 에이전트로 다시 검수한다. 두 번째도 FAIL이면 멈추고 사용자에게 알린다.

## 댓글 양식

앱 코드가 그대로인 PR은 시간, 표, 요구 사항 대신 "앱 코드(`APP_PATHS`)가 바뀌지 않아 앱을 켜지 않았다"와 바뀐 파일 목록을 쓴다. 시간과 사용량은 검수 에이전트가 끝났다는 알림의 값이다.

```markdown
## 검수: <판정>

- 검수한 커밋: <head>, main 쪽: <base>
- 걸린 시간과 사용량: <분>분, 토큰 <수>(검수 에이전트 <모델> <effort>)

| 해 본 동작    | main                       | 이 PR                      |
| ------------- | -------------------------- | -------------------------- |
| <동작과 입력> | ![](<사진 주소>)<br><결과> | ![](<사진 주소>)<br><결과> |

### 이슈 요구 사항

- [x] <요구 사항>: <증거>

### NOTES

- <main에도 있던 결함>
```
