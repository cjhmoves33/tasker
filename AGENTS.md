# Tasker 작업 안내

- md 파일과 그 안의 줄은 md 말고는 대신할 수 없을 때만 둔다. 결정은 ADR, 목표는 마일스톤, 할 일은 이슈, 규칙은 lint·타입·hook·권한 설정, 동작은 테스트·시나리오에 둔다.
- 주석은 그것 없이는 코드를 이해하거나 나중에 의도를 알 수 없을 때만 단다.
- 이름을 짓거나 문서를 쓰기 전에 [GLOSSARY.md](GLOSSARY.md)를 읽는다.
- 데이터는 도메인의 `apply`로만 바꾸고, 화면은 도메인 질의 결과를 그리기만 한다.
- 테스트는 쓰는 쪽이 보는 결과(돌려준 값, 저장된 데이터)로 확인하고, 결함을 고친 테스트나 시나리오는 고치기 전 코드에서 실패하는 것을 본다.
- 실제 데이터 폴더(`~/Library/Application Support/Tasker`)는 샌드박스 밖에서도 건드리지 않는다.
- `.claude` 아래 파일은 편집 도구로 고친다(샌드박스가 셸의 쓰기를 막는다).
- 일을 시작할 때 그 마일스톤 설명과 이슈를 먼저 읽는다. 요구 사항과 결정은 그것이 원본이다.
- 마일스톤과 이슈는 사용자와 정한 뒤 만든다.
- 검사를 건너뛰는 병합(`gh pr merge --admin`)은 사용자가 고른다.
- 문서·주석·커밋 메시지·이슈·PR은 한국어로 쓰고, 이슈를 닫는 커밋과 PR에는 `#번호`를 적는다.

## 따라 할 예시

새 코드를 쓰기 전에 같은 종류의 예시를 먼저 읽는다.

| 만들 것                                        | 예시                                                                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 도메인 명령                                    | `src/shared/domain/apply.ts`의 `case "task.toggle"`, 테스트 `domain.test.ts`의 "메뉴 막대 아이콘의 체크"                                     |
| 도메인 질의                                    | `src/shared/domain/queries.ts`의 `menuBar`, 테스트 `domain.test.ts`의 "메뉴 막대 아이콘의 메뉴"                                              |
| 화면과 메인 사이의 IPC                         | `src/shared/ipc.ts`의 `loginItemGet` → `src/preload/index.ts`의 `getLoginItem` → `src/main/index.ts`의 `ipcMain.handle(IPC.loginItemGet, …)` |
| 저장 형식 바꾸기(버전을 올리고 옛 파일을 옮김) | `src/main/persistence/index.ts`, `persistence.test.ts`의 버전 1 옮기기                                                                       |
| 화면에서 쓰는 순수 계산과 테스트               | `src/renderer/src/app/panelLayout.ts`, `panelLayout.test.ts`                                                                                 |
| 화면 확인 시나리오                             | `.claude/skills/verify-tasker/features/timeline.mjs`                                                                                         |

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

GitHub 마일스톤과 이슈(`gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

기본 다섯 상태 이름을 GitHub 라벨로 쓴다. See `docs/agents/triage-labels.md`.

### Domain docs

single-context: 루트 `GLOSSARY.md`와 `docs/adr/`. See `docs/agents/domain.md`.
