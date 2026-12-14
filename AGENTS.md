# Tasker 작업 안내

혼자 쓰는 macOS 업무 일정 체크리스트다(Electron, React, Astryx). 모듈 경계는 [docs/design/modules.md](docs/design/modules.md), 용어는 [GLOSSARY.md](GLOSSARY.md), 되돌리기 어려운 결정은 [docs/adr/](docs/adr/), 기능은 `docs/spec-<버전>.md`에 있다. 이름을 짓거나 문서를 쓰기 전에 용어집을 읽는다.

## 명령

- 설치: `pnpm install`. Electron 실행 파일까지 받는다([ADR 0007](docs/adr/0007-pnpm-as-package-manager.md)).
- 의존성 업데이트: Dependabot이 매주 PR을 연다(`.github/dependabot.yml`, [조사](docs/research/dependabot-pnpm.md)). Dependabot PR은 이 맥에서 push하지 않아 pre-push 훅(아래 "화면 확인")이 막지 못하므로, 묶음과 상관없이 병합하기 전에 그 브랜치에서 `pnpm install` 뒤 `pnpm verify`로 시나리오 전체를 돌린다. Astryx 묶음(`astryx`)은 그 전에 `pnpm exec astryx upgrade --from <옛 버전> --apply`, `pnpm exec astryx theme build src/themes/tasker/taskerTheme.ts`, `pnpm exec astryx theme add tasker`(사용자 캐시에 잠금을 만들어 샌드박스 밖에서)를 돌려 커밋한다. 테마를 다시 빌드하지 않으면 `pnpm check`의 디자인 검사가 실패한다. CI 설치가 `ERR_PNPM_IGNORED_BUILDS`로 실패하면 새 설치 스크립트를 읽고 `allowBuilds`에 적은 커밋을 PR로 main에 넣은 뒤 Dependabot PR에 `@dependabot rebase`를 단다. Dependabot 브랜치에 직접 커밋하면 그 PR의 리베이스가 멈춘다.
- 검사: `pnpm check`(서식, 타입, lint, 쓰지 않는 코드(`pnpm check:unused`, knip), 테스트, 빌드, `astryx doctor`). 커밋하기 전에 통과해야 하고, Claude Code hook이 `git commit` 전에 돌려 실패하면 막는다(`.claude/settings.json`). 실패하면 코드를 고친다. 규칙을 끄거나 `oxlint-disable` 주석을 달아야겠으면 먼저 이유를 말하고 묻는다.
- 서식: Prettier가 맞춘다. Claude Code hook이 파일을 고칠 때마다 그 파일에 돌리고, 한꺼번에 맞출 때는 `pnpm format`.
- 테스트 파일 하나: `pnpm test src/shared/domain/domain.test.ts`, 이름으로 고르기: `pnpm test -t '반복 할 일'`.
- 화면 확인: 화면이나 메인 프로세스 동작을 바꿨으면 `verify-tasker` 스킬로 빌드한 앱에 실제 입력을 보내 확인한다. 작업 중에는 바꾼 코드가 닿는 기능만 돌리고(`pnpm verify timeline`), push하기 전에 기능 이름 없이 `pnpm verify`로 시나리오 전체를 통과시킨다. 앱 코드(범위는 `scripts/verify-gate.mjs`)를 바꾼 push는 git pre-push 훅(`.githooks/pre-push`)이 통과 표시(`out/verify/passed.json`)와 견줘 막는다(#30). 표시는 시나리오가 돈 앱 코드의 내용이라, 통과한 뒤 앱 코드를 고쳤으면 다시 돌리고 문서만 고쳤으면 그대로 push된다. 브랜치를 바꿨으면 `pnpm install` 뒤에 돌린다(표시는 설치된 라이브러리를 보지 않는다). 훅은 `pnpm install`이 켜고 `pnpm check`가 켜졌는지 본다. 훅을 건너뛰는 git 호출(`--no-verify`, `core.hooksPath` 바꾸기)은 Claude Code hook(`.claude/hooks/no-hook-bypass.mjs`)이 막으니, 커밋 메시지에 이 말을 적을 때는 `git commit -F`로 파일을 넘긴다. PR 설명에는 통과 표시에 적힌 통과 수와 걸린 시간을 적는다. 화면 한 장만 찍을 때는 단계 없이 `node .claude/skills/verify-tasker/driver.mjs out/capture/<이름> [--state=…]`(`처음.png` 한 장). 화면이 바뀌는 PR에는 고치기 전·후 스크린샷을 올린다(같은 스킬의 "PR에 화면 올리기").
- 설치본 바꾸기: 사용자가 `/install-app`으로 부를 때만 한다.
- 샌드박스: Claude Code의 셸 명령은 샌드박스에서 돈다(`.claude/settings.json`). 실제 데이터 폴더를 읽지 못하고, `.claude/skills`·`.claude/hooks`·`.claude/settings.json`과 `.git/config`·`.git/hooks`는 셸로 고치지 못한다(`.claude`는 편집 도구로 고친다). 밖에서 도는 예외는 Electron을 띄우는 `pnpm verify`, `node .claude/skills/verify-tasker/driver.mjs`, `pnpm dev`·`pnpm dist`와 `pnpm install`·`pnpm add`, `gh`, `git switch`다. 예외 명령은 단독으로 실행한다. 다른 명령과 잇거나(`|`·`&&`·`;`) `cd`·파일 리다이렉트·명령 치환·앞에 붙인 환경 변수와 함께 쓰면 예외가 듣지 않으므로, hook(`.claude/hooks/excluded-alone.mjs`)이 돌리기 전에 막는다.
- git: 브랜치는 `git switch`로만 옮긴다. 샌드박스 밖에서 돌아 `.claude` 파일까지 함께 바뀐다(`git checkout <브랜치>`는 그 파일을 바꾸지 못하고 나머지만 옮긴다). `.git/config`를 쓰는 형태는 피한다(예외는 샌드박스 밖에서 도는 `pnpm install`이 훅 폴더를 켜는 `prepare`뿐이다): push는 `-u` 없이 `git push origin <브랜치>`, PR은 `gh pr create --head <브랜치>`, 시작점을 주는 `git branch`에는 `--no-track`.

## 지킬 것

- **실제 데이터 폴더(`~/Library/Application Support/Tasker`)는 읽지도 고치지도 않는다.** `pnpm dev`도 `TASKER_DATA_DIR` 없이 켜면 이 폴더를 쓴다. 앱을 켜 볼 때는 `verify-tasker`를 쓴다. 표본 데이터의 사본으로 켠다.
- 데이터를 바꾸는 길은 도메인의 `apply` 하나다. 화면은 도메인 질의 결과를 그리기만 하고 계산하지 않는다. 테스트도 `apply`와 질의로 한다(modules.md 1장).
- 저장 형식을 바꾸면 버전을 올리고, 저장 모듈이 옛 파일을 옮기며 사본을 남긴다(`persistence.test.ts`의 버전 1 옮기기처럼).
- 화면은 아래 Astryx 블록대로 컴포넌트와 토큰으로 그린다. `div`·`span`, `className`·`style`, 새 CSS 파일은 lint가 막는다. 예외는 직접 그리는 두 화면, 캘린더(`CalendarView`, FullCalendar를 `calendar.css`로 덮음)와 타임라인(`TimelineView`, ADR 0005)뿐이다. 그 밖에 꼭 필요하면 먼저 묻는다.
- 테스트는 쓰는 쪽이 보는 결과(돌려준 값, 저장된 데이터)를 확인한다. 결함을 고쳤으면 고치기 전 코드에서 그 테스트나 시나리오가 실패하는지 본다.
- main은 PR로만 바뀐다(GitHub 저장소 규칙 `main`). PR은 CI의 `pnpm check`가 통과해야 병합되고, main은 지우거나 강제 push할 수 없다. 검사를 건너뛰는 병합(`gh pr merge --admin`)은 사용자가 고른다.
- 문서, 주석, 커밋 메시지, 이슈, PR은 한국어로 쓴다. 커밋 제목은 `git log`의 형식(`feat(domain): …`)을 따르고, 이슈를 닫는 커밋이나 PR에는 `#번호`를 적는다.

## 막는 장치

에이전트가 되풀이한 실수와 그것을 막는 장치다. 장치는 `pnpm check`에서 돌고, 이 저장소만의 lint 규칙은 `scripts/lint/tasker.mjs`에 `tasker/<이름>`으로 둔다. oxlint 규칙의 영어 문구가 고칠 길을 말하지 않으면 이 표의 규칙 칸을 따른다. 표에 없는 실수를 지적받으면 고치고 한 줄을 더한다.

| 규칙                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 막는 장치                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 오류를 던지는지 보는 테스트는 무엇이 던져졌는지 본다. 도메인 거부는 `toThrow(new DomainError("코드"))`, 그 밖의 오류는 문구(문자열이나 정규식)로 본다                                                                                                                                                                                                                                                                                                                                                                                                                                        | lint `vitest/require-to-throw-message`(인자 없는 `toThrow()`), `tasker/to-throw-what`(`toThrow(DomainError)`처럼 종류만 주는 꼴)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 주석에는 코드만 보고 알 수 없는 바깥 사정(플랫폼·라이브러리 동작, 지켜야 할 계약)만 적는다. 어느 명세·이슈·점검에서 정했는지는 커밋과 이슈에, 경계와 용어는 modules.md와 GLOSSARY.md에 둔다                                                                                                                                                                                                                                                                                                                                                                                                  | lint `tasker/no-history-comments`(JS·TS 주석의 작업 이력·명세 번호, 구획 배너, modules.md·용어집 가리키기, 테스트 이름의 작업 이력). lint가 읽지 않는 CSS·셸·YAML·`.oxlintrc.json` 주석과, 코드나 문서를 다시 말하는 주석은 리뷰가 본다                                                                                                                                                                                                                                                                                                                                                                                                          |
| 값을 `as`나 `!`로 믿지 않고, `@ts-` 주석으로 타입 오류를 덮지 않는다. 바깥 값(IPC·파일·`JSON.parse`·`onChange` 문자열·EventTarget)은 `unknown`으로 받아 `isRecord`·`isData`·목록의 `find`·`typeof`·`instanceof`로 좁힌다. 없을 수 있는 값은 `if (x === undefined)`로 좁혀 `throw`·`return`하거나, 값이 늘 있게 타입을 고친다. `?.`·`?? 기본값`·`[0]`으로 없는 경우를 감추지 않는다                                                                                                                                                                                                           | lint `typescript/no-unsafe-type-assertion`(좁히는 `as`), `tasker/no-non-null-assertion`(`!`), `tasker/no-ts-suppress`(`@ts-expect-error`·`@ts-ignore`·`@ts-nocheck`), TS 파일의 `typescript/no-unsafe-assignment`·`no-unsafe-argument`·`no-unsafe-return`·`no-unsafe-member-access`·`no-unsafe-call`(단언 없이 `any`를 쓰는 길). 타입 가드 함수의 본문, IPC 처리기 매개변수에 적은 타입, `Promise<any>`를 그대로 돌려주는 함수(preload의 `ipcRenderer.invoke`), `?? arr[0]`은 lint가 보지 못해 리뷰가 본다                                                                                                                                       |
| 명령이 거부되면 그 문구를 꼭 보인다. 상세 패널의 글자 칸(이름, 메모, 시각)은 `useDraft`로 고쳐, 거부되면 칸을 원래 값으로 되돌리고 오류 안내로 보인다. 그 밖에 칸이 있으면(고르기, 날짜, 태그) 칸 아래에(그 칸의 오류 state를 바꾸는 함수, `errorStatus`), 칸이 없으면(체크, 복원, 확인 창) 오류 안내로(`useRejectionToast()`) 보인다. 사이드바 태그 이름 칸은 Enter면 칸 아래에, 칸에서 나가면 오류 안내로 보인다                                                                                                                                                                           | 타입 `Dispatch`(`src/renderer/src/app/useTasker.ts`): 결과를 돌려주지 않고 두 번째 인자 `showRejection`을 꼭 받는다. 그래서 `dispatch(command)`, `() => { dispatch(command); }`, 이 인자를 받지 않는 콜백 타입(`OnDelete` 등) 자리에 넘기기는 타입 오류다. `useDraft`·`MemoEditor`는 명령을 만드는 함수와 `dispatch`를 받아 직접 보내서, 그 사이에 `showRejection`을 빠뜨릴 콜백이 없다. 받은 문구를 보이지 않는 함수(`dispatch(command, () => {})`), `showRejection`을 빼고 정한 컴포넌트 사이 콜백(`(v) => void`)이나 받은 `showRejection` 대신 다른 함수를 넘기는 감싸는 함수, `useDraft` 없이 만든 새 글자 칸은 타입이 막지 못해 리뷰가 본다 |
| 화면과 메인·저장 모듈은 날짜를 계산하거나 판정하지 않고, 화면은 데이터의 칸을 읽어 완료·휴지통 여부를 정하지 않는다. 남은 날·묶음 날짜·완료일은 도메인 질의가 준 값을 쓰고, 날짜 글자는 `src/shared/domain`의 날짜 함수(`dateParts`·`weekdayOf`·`daysBetween`·`toTime` 등)로 만든다. 맞는 함수나 값이 없으면 도메인(`dates.ts`나 질의)에 더해 `index.ts`로 내보내고 `domain.test.ts`에 테스트를 둔다                                                                                                                                                                                         | lint `no-restricted-imports`(`src/renderer`·`src/main`에서 `date-fns` 가져오기), `no-restricted-properties`(`src/renderer`에서 `completedAt`·`deletedAt` 읽기. 이름만 보므로 질의 결과의 칸은 `done`·`completedOn`처럼 다른 이름으로 짓는다). 날짜 문자열을 `slice`로 자르거나 `replace`로 고치기, `new Date(…).getDay()`, `data.areas` 같은 다른 칸 읽기, 도메인의 상수·문구를 화면에 다시 적기는 lint가 보지 못해 리뷰가 본다                                                                                                                                                                                                                  |
| 기능을 지우거나 새 길로 바꿨으면 옛 길과 이제 아무도 쓰지 않는 코드를 같은 변경에서 지운다. 다른 파일에서 쓰지 않는 export는 export를 떼고(도메인 `index.ts`의 재수출이면 그 줄을 지운다), 아무도 쓰지 않는 함수·타입·파일·의존성은 지운다. `knip.jsonc`의 `entry`·`ignoreIssues`에는 node로 바로 돌리는 스크립트, astryx CLI가 읽는 테마 원본, astryx가 만든 파일만 넣는다. 그 밖에 꼭 남겨야 하면 먼저 묻고, 승인받으면 묶음(`export { … }`) 위가 아니라 그 이름 바로 위에 `/** @public <이유> (<YYYY-MM-DD>까지, <승인한 사람>) */`를 단다. 같은 일을 하는 `@beta`·`@alias`는 쓰지 않는다 | `pnpm check:unused`(knip, `knip.jsonc`): 다른 파일에서 쓰지 않는 export·재수출, 아무도 가져가지 않는 파일, 쓰지 않는 의존성, 없는 경로를 가리키는 `knip.jsonc` 항목. 진입 파일(package.json 스크립트가 부르는 `scripts/*.mjs`, `knip.jsonc`의 `entry`)의 export, 쓰는 함수의 매개변수·반환 타입에만 쓰인 타입, 테스트에서만 쓰는 export, 화면이 읽지 않는 질의 결과 칸, 아무도 읽지 않는 CSS 변수, 늘 같은 값인 prop·인자, 환경 변수로 갈리는 옛 분기, 셸·JSON 파일은 knip이 보지 못해 리뷰가 본다                                                                                                                                               |
| 화면 문구·주석·테스트 이름·문서·확인 스킬에는 GLOSSARY.md가 정한 말을 쓰고 `_Avoid_` 말은 쓰지 않는다. 사용자가 말을 바로잡으면 고친 뒤, 그 용어의 `_Avoid_`에 더하고(용어가 없으면 새로 만든다) 그 잘못을 글자 그대로 잡는 짧은 구절을 `_검사_` 줄에 더한다. 같은 낱말이 다른 용어의 바른 이름이기도 하면(되돌리기와 실행 취소처럼) 낱말 하나가 아니라 잘못 쓴 꼴로 좁힌다                                                                                                                                                                                                                  | `pnpm check:terms`(`scripts/check-terms.mjs`): GLOSSARY.md 각 용어의 `_검사_` 구절이 든 줄(git이 아는 글 파일 전부, 용어집 본문 포함). `_검사_` 줄이 하나도 없으면 실패한다. `.scratch/`·`docs/adr/`·`docs/research/`와 끝난 버전의 명세·기능 테스트 보고서(`docs/spec-v1~3.md`, `docs/walkthrough.html`·`walkthrough-v2.html`)는 기록이라 보지 않는다. 새 버전의 명세는 본다. `_검사_`에 없는 `_Avoid_` 말, 꼴이 다른 구절("제목이", "제목에"처럼), 실행 중에 이어 붙이는 문구(`` `${kind}의 ${label}` ``처럼), 커밋 메시지는 리뷰가 본다                                                                                                       |

## 작업 계획

- 할 일과 진행 상황은 GitHub 마일스톤과 이슈에 둔다(`docs/agents/issue-tracker.md`). 명세·ADR·용어집·모듈 설계·조사는 저장소 `docs/`에 두고 이슈에서 링크한다.
- 마일스톤 단위는 일에 맞게 정한다(버전 하나, 기능 하나, 정비 하나). 마일스톤과 이슈는 사용자와 정한 뒤 만든다.
- 일을 시작할 때 그 마일스톤 설명과 이슈를 먼저 읽는다: `gh api repos/cjhmoves33/tasker/milestones/<번호> --jq .description`, `gh issue view <번호> --comments`. 범위와 결정은 이것이 원본이다.
- 버전 하나의 진행 방식(그릴링 → 명세 → 이슈 → 이슈마다 tdd·code-review·커밋 → 마무리 리뷰·`pnpm verify`·사람 확인)은 그 마일스톤 설명을 따른다. `/to-spec`, `/to-tickets`, `/implement`는 사용자만 입력한다.

## 따라 할 예시

새 코드를 쓰기 전에 같은 종류의 예시를 먼저 읽는다.

| 만들 것                          | 예시                                                                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 도메인 명령                      | `src/shared/domain/apply.ts`의 `case 'task.toggle'`, 테스트 `domain.test.ts`의 "메뉴 막대 아이콘의 체크"                                     |
| 도메인 질의                      | `src/shared/domain/queries.ts`의 `menuBar`, 테스트 `domain.test.ts`의 "메뉴 막대 아이콘의 메뉴"                                              |
| 화면과 메인 사이의 IPC           | `src/shared/ipc.ts`의 `loginItemGet` → `src/preload/index.ts`의 `getLoginItem` → `src/main/index.ts`의 `ipcMain.handle(IPC.loginItemGet, …)` |
| 저장 형식과 옮기기               | `src/main/persistence/index.ts`, `persistence.test.ts`                                                                                       |
| 화면에서 쓰는 순수 계산과 테스트 | `src/renderer/src/app/panelLayout.ts`, `panelLayout.test.ts`                                                                                 |
| 화면 확인 시나리오               | `.claude/skills/verify-tasker/features/timeline.md`                                                                                          |

<!-- `astryx init`이 만드는 블록이라 서식을 맞추지 않는다 -->
<!-- prettier-ignore-start -->
<!-- ASTRYX:START -->
Astryx v0.7.22 · 178 components
CLI: run every command as `pnpm exec astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.
When asked to share a page as one file, run `astryx experimental export <page.tsx>`: the file opens anywhere and its controls work; `--reverse` gets the source back.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then tokens (var(--color-*|--spacing-*|--radius-*)). No raw hex/px. No StyleX/Tailwind compiler here — don't use xstyle/utility classes directly. Some templates use StyleX and need a compiler plugin; see `astryx docs styling-overview`.
- Palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app, never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page. Run `astryx theme add <slug>` to import; in code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->
<!-- prettier-ignore-end -->

## Agent skills

### Issue tracker

GitHub Issues와 마일스톤(`gh`). 명세는 저장소 `docs/spec-<…>.md`에 두고 마일스톤에서 링크한다. 2026-12-13 전 티켓은 `.scratch/<버전>/issues/`에 기록으로 남아 있다. See `docs/agents/issue-tracker.md`.

### Triage labels

기본 다섯 상태 이름을 GitHub 라벨로 그대로 쓴다(이슈 하나에 하나). See `docs/agents/triage-labels.md`.

### Domain docs

single-context: 루트 `GLOSSARY.md`와 `docs/adr/`. See `docs/agents/domain.md`.
