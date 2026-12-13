# Dependabot이 pnpm 12 설정을 다루는지 조사 (이슈 #12 "Dependabot으로 의존성 업데이트 받기")

- 조사일: 2026-12-13
- 대상: 이 저장소의 pnpm 12.23.0(`package.json`의 `packageManager`), `pnpm-lock.yaml`(`lockfileVersion: '9.0'`, YAML 문서 두 개), `pnpm-workspace.yaml`(`allowBuilds`만 있음), `.github/workflows/check.yml`. Dependabot은 dependabot-core `main` `f74bba0`(2026-12-12, 마지막 릴리스 v0.408.0은 2026-12-07 [12])과 GitHub Docs 원본(github/docs `9fb6558`, 2026-12-11)을 봤다. pnpm은 v12.23.0 태그 소스(`2939f38`, 2026-11-22)와 pnpm.io의 12.x 문서(12.29.0 기준)를 봤다.
- 근거: docs.github.com의 Dependabot 문서(원본 저장소 github/docs의 같은 파일), GitHub Changelog, dependabot-core 소스·이슈·PR·릴리스, pnpm.io 문서와 pnpm 저장소의 태그 소스, `gh api`로 읽은 이 저장소 설정. 각 주장 뒤의 `[번호]`는 맨 아래 참고 자료 번호다.
- 한계: **Dependabot을 실제로 켜서 돌려 보지 않았다.** GitHub가 지금 운영하는 updater 이미지가 어느 커밋에서 빌드됐는지 확인하지 못했다. 소스는 `main` 기준이라 운영 중인 동작과 며칠 차이가 날 수 있다. 소스를 읽고 추론한 내용은 "(소스 해석)", 제안은 "(설계 제안)"으로 표시했다.

## 요약

1. **이 저장소에 `npm` 생태계 Dependabot을 지금 켜도 된다. 다만 첫 작업 로그는 꼭 확인해야 한다.** GitHub 지원 표에 pnpm v7~v12가 있고, github.com에서는 2026-10-20부터 pnpm 11·12를 지원한다 [1][2]. dependabot-core도 pnpm 12를 지원 버전에 넣었고, pnpm 11·12가 쓰는 두 문서짜리 잠금 파일에서 두 번째 문서를 읽는다 [9-b][9-f]. **막힐 수 있는 지점은 하나다.** `packageManager`로 고정한 pnpm(12.23.0)이 Dependabot 이미지에 미리 넣은 버전(12.22.0)과 다르면 pnpm 12 실행 파일을 내려받지 못해 모든 의존성이 `unknown_error`로 끝난다는 보고가 열려 있다(#17187, 2026-12-09 보고, 메인테이너 답 없음) [11-a][9-a]. 이 저장소가 바로 그 조건이다. 재현은 하지 못했다.
   - 대안(설계 제안): `github-actions`와 함께 켜고, 첫 작업 로그를 "의존성 그래프 → Dependabot → Recent update jobs"에서 본다 [8]. `Could not download the pnpm 12.23.0 binary`가 보이면 npm 블록만 `open-pull-requests-limit: 0`으로 멈추고 [3-d], #17187이 고쳐지거나 이미지의 pnpm이 올라가기를 기다린다. 이슈에 적힌 우회(`packageManager`를 이미지 버전에 맞추기)는 이미지가 바뀔 때마다 따라가야 해서 권하지 않는다 [11-a].
2. **pnpm 버전은 `packageManager`를 따른다.** Dependabot은 잠금 파일 이름으로 pnpm을 고르고, `packageManager`의 `pnpm@12.23.0`을 Corepack으로 설치한 뒤, Corepack 경유로 `pnpm`을 실행한다 [9-c][9-d][9-e]. 고정이 없으면 이미지 기본 pnpm(12.22.0)을 쓴다 [9-a][9-d].
3. **Dependabot은 잠금 파일만 고치고 설치 스크립트를 돌리지 않는다.** `pnpm install --lockfile-only`나 `pnpm update … --lockfile-only --no-save -r`만 실행한다 [9-g]. pnpm 12.23.0은 `--lockfile-only`일 때 빌드 허용 검사를 아예 만들지 않는다 [14-a](소스 해석). 그래서 `allowBuilds`에 없는 스크립트가 있어도 Dependabot 작업은 실패하지 않고 PR이 열린다. **문제는 이 CI의 `pnpm install --frozen-lockfile`에서 `ERR_PNPM_IGNORED_BUILDS`로 드러난다** [13-a][13-e]. Dependabot은 `allowBuilds`를 읽지도 고치지도 않는다 [9-g](소스 해석).
4. **`minimumReleaseAge`와 cooldown은 서로 맞물린다.** Dependabot은 cooldown 일수를 분으로 바꿔 `--config.minimum-release-age`로 넘긴다. 그래서 새로 풀리는 전이 의존성도 그 기간보다 새 버전을 받지 않는다 [9-g][9-h]. 이 저장소는 `minimumReleaseAge`를 적지 않아 Dependabot이 pnpm 기본값(1일)을 모르지만, Dependabot 기본 cooldown(3일)과 아래 제안 값이 모두 1일보다 길어 부딪치지 않는다 [9-i][3-a](소스 해석).
5. **cooldown 문법:** `default-days`, `semver-major-days`, `semver-minor-days`, `semver-patch-days`, `include`, `exclude`를 쓴다. 일수는 1~90이고, `include`·`exclude`는 각각 최대 150개다 [3-a][4]. semver별 일수는 npm에서 되고 github-actions에서는 안 된다. 보안 업데이트에는 적용되지 않는다. cooldown을 적지 않아도 github.com은 버전 업데이트에 3일을 기본으로 적용한다 [3-a][9-j].
6. **github-actions:** `directory: "/"`이면 `.github/workflows`와 루트 `action.yml`을 본다 [3-b][5]. `@v7` 같은 메이저 태그는 자릿수가 같은 태그(`@v8`)로 올린다 [9-k](소스 해석). cooldown은 `default-days`만 적용된다 [3-a][9-k].
7. **덤:** 열린 버전 업데이트 PR은 기본 5개까지다(보안 업데이트는 따로 10개, 바꿀 수 없음) [3-d]. Dependabot PR의 워크플로는 포크 PR처럼 읽기 전용 `GITHUB_TOKEN`과 Dependabot 시크릿만 받는다 [6]. 이 CI는 시크릿을 쓰지 않고 `contents: read`만 쓰므로 그대로 돈다(소스 해석).

## `.github/dependabot.yml` 초안 (설계 제안)

```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    # pnpm 기본 minimumReleaseAge(1일)보다 모두 길다
    cooldown:
      default-days: 7
      semver-major-days: 30
      semver-minor-days: 7
      semver-patch-days: 3
    groups:
      # 화면에 들어가는 라이브러리. 병합 전에 로컬에서 pnpm verify를 돌린다
      production:
        dependency-type: "production"
        update-types: ["minor", "patch"]
      # 빌드·검사 도구. CI의 pnpm check로 충분하다. Electron은 따로 PR로 받는다
      development:
        dependency-type: "development"
        exclude-patterns: ["electron"]
        update-types: ["minor", "patch"]

  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"
    cooldown:
      default-days: 7
    groups:
      actions:
        patterns: ["*"]
```

- 메이저 업데이트와 Electron은 그룹에 넣지 않아 PR 하나에 하나씩 온다. 그룹에 맞지 않는 업데이트는 따로 PR이 된다 [3-c]. `dependency-type`은 npm에서 지원된다 [3-c].
- `production` 그룹 PR과 Electron PR은 이슈 #12대로 병합 전에 `pnpm verify`를 돌린다. (2026-12-13 #30부터는 묶음과 상관없이 모든 Dependabot PR을 병합 전에 로컬에서 `pnpm verify`로 확인한다.)
- 최종 설정은 `.github/dependabot.yml`이다(이 초안과 같다).
- 요일·시각은 `day`, `time`, `timezone`으로 정할 수 있다. 적지 않으면 월요일 임의 시각에 돈다 [3-e].
- 보안 업데이트는 저장소 설정에서 꺼져 있다(`dependabot_security_updates: disabled`) [16]. 켜려면 6절의 주의를 먼저 본다.

---

## 1. Dependabot이 돌리는 pnpm (질문 1)

### 1.1 지원 범위와 시기

- GitHub 지원 표: pnpm(YAML 값 `npm`) "v7, v8, v9, v10, v11, v12". 버전 업데이트와 보안 업데이트를 모두 지원한다 [1]. v11·v12는 기능 플래그 `dependabot-npm12-pnpm11-pnpm12-bun14`로 표시되고, 이 플래그는 fpt·ghec 전체, GHES ≥3.24에 켜져 있다 [1]. GitHub Changelog(2026-10-20): "Dependabot now supports npm 12, pnpm 11 and 12, and Bun 1.4 … available to all github.com users" [2].
- 같은 문서의 pnpm 절(github.com용): "When pnpm writes `pnpm-lock.yaml` as two YAML documents, the dependency graph detects direct and transitive application dependencies in the second document. This is the default format for pnpm 12 projects that pin a pnpm version." [1] 이 저장소의 잠금 파일이 그 형식이다. 1~11행은 pnpm 자신(`packageManagerDependencies`), 177행부터는 프로젝트 의존성이다 [16].
- 코어 시점: "Bump pnpm to 11.25.0 and add pnpm 12 support"(#16169, 2026-09-15 병합), "[Part 1 of 3] PNPM upgrade from 11.x.x to 12.x.x"(#16513, 2026-10-09 병합), 이미지의 pnpm을 12.22.0으로 올린 #16996(2026-11-25 병합) [10].
- 소스: `PNPMPackageManager::SUPPORTED_VERSIONS`가 7~12이고 지원 중단 목록은 비어 있다 [9-b]. 잠금 파일 파서는 "pnpm 11 can prepend an environment lockfile before the project lockfile"라는 주석과 함께 마지막 문서만 떼어 읽는다 [9-f]. `helpers.rb`는 "pnpm 12 only reads lockfileVersion 9.x"라고 적는다 [9-d].

### 1.2 버전을 고르는 방법

- 패키지 매니저는 잠금 파일 이름 → `packageManager` → `engines` 순으로 고른다 [9-c]. `pnpm-lock.yaml`이 있으므로 pnpm이다.
- `packageManager`가 `pnpm@x.y.z`이면 그 버전을 쓰고 `engines`는 보지 않는다. 버전은 `corepack install pnpm@12.23.0 --global --cache-only`로 받는다 [9-c][9-d].
- 실제 명령은 `pnpm <명령>`이다. 고정이 있으면 다른 major로 바꿔 끼우지 않고 그대로 실행한다(`matching_pnpm_major`가 `pnpm@` 고정이면 `nil`) [9-d]. 이미지의 `pnpm`은 Corepack shim으로 연결돼 있다 [9-a][9-e]. 그래서 Corepack이 `packageManager`를 읽어 12.23.0을 실행한다(소스 해석).
- 고정이 없을 때: 잠금 파일이 9.0 이상이면 이미지 기본(`PNPM_VERSION=12.22.0`, Corepack으로 설치)을 쓰고, 6.x면 pnpm 8, 5.4면 pnpm 7로 바꿔 돌린다 [9-a][9-d].
- 이미지의 Node는 24다. 이 저장소처럼 `engines.node`와 `.nvmrc`가 없으면 그 Node로 돈다 [9-a][9-d](소스 해석). CI는 Node 26을 쓰지만, `--lockfile-only`는 아무것도 실행하지 않으므로 차이가 날 일은 적다(소스 해석).

### 1.3 고정 버전이 이미지 버전과 다를 때의 위험

- pnpm 12의 npm 패키지는 처음 실행할 때 네이티브 바이너리 `@pnpm/exe.<platform>`을 `fetch()`로 내려받는 launcher다. Dockerfile은 이 다운로드가 Dependabot 프록시를 거치게 하려고 `NODE_USE_ENV_PROXY=1`을 넣었다(#16170, 2026-09-15) [9-a][10].
- 그런데도 #17187(열림, 2026-12-09)은 `"packageManager": "pnpm@12.10.1"`을 고정한 공개 저장소에서 사설 레지스트리 없이 매번 실패한다고 보고한다. 2026-12-04에 빌드한 이미지에서 2026-12-02부터 2026-12-09까지 실패했다. 로그는 `Could not download the pnpm 12.10.1 binary: Could not reach https://registry.npmjs.org/@pnpm/exe.linux-x64/12.10.1: fetch failed`이고, 모든 의존성이 `unknown_error`로 끝났다 [11-a]. 원인은 아직 확정되지 않았고 고치는 PR도 찾지 못했다.
- #17068(열림)은 같은 코드 경로에서 사설 레지스트리(`replaces-base`)의 서명 문제를 다룬다. 이 저장소와는 상관없다 [11-b].
- 이 저장소는 12.23.0(2026-11-22 릴리스)을 고정했고 이미지는 12.22.0(2026-11-17 릴리스)이라 같은 조건이다 [9-a][15][16]. 실제로 실패하는지는 켜 봐야 안다.

## 2. 잠금 파일을 고칠 때: 설치 스크립트와 `allowBuilds` (질문 2)

### 2.1 Dependabot이 실행하는 명령

- 직접 의존성 버전을 고칠 때는 `pnpm install --lockfile-only`를 돌린다. 여러 의존성을 한꺼번에 고칠 때는 `pnpm update <이름@버전…> --lockfile-only --no-save -r`을 돌린다. 둘 다 아래 2.3의 나이 제한 옵션을 붙인다 [9-g]. npm 경로와 달리 `--ignore-scripts`는 붙이지 않는다 [9-g].
- pnpm 문서: `install --lockfile-only`는 "only updates `pnpm-lock.yaml` and `package.json`. Nothing gets written to the `node_modules` directory." `update --lockfile-only`는 "Update `pnpm-lock.yaml` without downloading dependencies or changing `node_modules`." [13-c]
- pnpm 12.23.0 소스: `--lockfile-only`이면 `AllowBuildPolicy`를 만들지 않고 잠금 파일만 쓰고 끝낸다(`materialization.rs` 165–189행) [14-a]. 그래서 `allowBuilds` 확인도, 스크립트 실행도, `ERR_PNPM_IGNORED_BUILDS`도 이 단계에서는 일어나지 않는다. 루트의 `postinstall`(`install-electron`)이 이 모드에서 도는지는 소스에서 찾지 못했다. 다만 `node_modules`를 만들지 않으므로 돌 이유가 없다(소스 해석).
- dependabot-core의 npm_and_yarn 코드에는 `allowBuilds`·`strictDepBuilds`를 다루는 곳이 없다(검색 결과 0건) [9-g](소스 해석). 그래서 Dependabot PR은 `pnpm-workspace.yaml`의 `allowBuilds`를 바꾸지 않는다.

### 2.2 새 설치 스크립트가 드러나는 곳

- pnpm은 `allowBuilds`에 없는 패키지를 "unreviewed"로 본다. `strictDepBuilds`(기본 `true`)이면 설치가 실패한다 [13-a]. 오류 코드는 `ERR_PNPM_IGNORED_BUILDS`다 [13-e].
- 순서(소스 해석): Dependabot 작업은 성공하고 PR이 열린다 → `check.yml`의 `pnpm install --frozen-lockfile` 단계가 `ERR_PNPM_IGNORED_BUILDS`로 실패한다. 업데이트 때문에 전이 의존성에 새 스크립트가 생겨도 마찬가지다.
- 고치는 법(설계 제안): 스크립트가 하는 일을 읽고 ADR 0007대로 `allowBuilds`에 허용 여부와 이유를 적는다. 그 커밋은 main에 넣고 PR에 `@dependabot rebase`를 단다 [7]. Dependabot 브랜치에 직접 커밋하면 Dependabot은 그 PR을 더는 리베이스하지 않는다(커밋 메시지에 `[dependabot skip]`을 넣으면 예외) [7].

### 2.3 `minimumReleaseAge`와의 관계

- pnpm 12 기본값: `minimumReleaseAge` 1440분(1일) [13-b]. `minimumReleaseAgeStrict`는 값을 직접 적으면(설정 파일, 환경 변수, 명령줄) `true`이고, 기본 1440분일 때는 `false`다. `false`이면 맞는 버전이 없을 때 더 새 버전으로 물러선다 [13-b].
- 업데이트 검사 단계: Dependabot은 `pnpm-workspace.yaml`에 **적힌** `minimumReleaseAge`만 읽어 cooldown의 하한으로 쓴다(#16757, 2026-11-05 병합) [9-d][9-i][10]. 이 저장소는 적지 않았으므로 하한이 없다. 그래도 직접 의존성은 cooldown(기본 3일)으로 고르므로 1일보다 새 버전을 고르지 않는다 [9-j](소스 해석).
- 잠금 파일 단계: 이번 업데이트들의 cooldown 일수 중 **가장 작은 값**을 분으로 바꿔 `--config.minimum-release-age=<분>`과 `--config.minimum-release-age-strict=false`로 넘긴다. 업데이트 하나라도 cooldown `exclude`에 걸리면 이 제한을 넘기지 않는다 [9-g][9-h]. 이미 잠금 파일에 있는 기간 안 항목 때문에 실패하지 않도록 pnpm 11.3 이상이면 `--config.trust-lockfile=true`를 붙인다 [9-g].
- 보안 업데이트는 `--config.minimum-release-age=0`으로 제한을 끈다 [9-g]. 반면 pnpm의 `install`은 `trustLockfile`이 꺼져 있으면 잠금 파일의 모든 항목에 `minimumReleaseAge`를 다시 적용한다 [13-b][13-d]. pnpm 12.23.0 설정 소스에도 기본 1440이 "잠금 파일이 읽은 모든 (이름, 버전) 항목"의 검사에 쓰인다고 적혀 있다 [14-b]. 따라서 나온 지 하루가 안 된 수정 버전을 넣은 보안 PR은 이 CI의 `--frozen-lockfile` 설치에서 `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`으로 실패하고, 하루 뒤 다시 돌리면 통과할 것이다(소스 해석, 확인하지 못함).

## 3. `cooldown` (질문 3)

- 위치: `updates[]` 항목 아래. 버전 업데이트에만 적용되고, 보안 업데이트에는 적용되지 않는다 [3-a].
- 키(모두 선택) [3-a]:
  - `default-days`: semver 규칙이 없는 의존성의 기간이다. 적지 않으면 3일이다.
  - `semver-major-days`, `semver-minor-days`, `semver-patch-days`: SemVer를 지원하는 패키지 매니저에서만 쓴다. 적지 않으면 `default-days`를 쓴다(코어도 0이면 `default-days`로 바꾼다 [9-j]).
  - `include`, `exclude`: 의존성 이름 목록으로 각각 최대 150개다. `*` 와일드카드를 쓸 수 있고, 둘 다에 있으면 `exclude`가 이긴다.
- 범위: "The number of cooldown days must be between 1 and 90." [4]
- 생태계별 지원 표 [3-a]: "NPM and Yarn"은 기본 일수와 SemVer별 일수를 모두 지원한다. GitHub Actions는 기본 일수만 지원하고 SemVer별 일수는 지원하지 않는다. 코어의 github-actions 검사도 `default_days`만 읽는다 [9-k].
- 기본 cooldown: `dependabot-cooldown-default-days` 플래그(fpt·ghec 전체, GHES >3.21)에서 "Apply a default cooldown period of 3 days to version updates, even when `cooldown` is not configured … does not apply to security updates." [3-a] 코어의 `DEFAULT_COOLDOWN_DAYS = 3`과 일치한다 [9-j].
- 문서 예시는 이 저장소의 계획과 같은 30·7·3일을 쓴다 [4].

## 4. `github-actions` (질문 4)

- `directory: "/"`: "Dependabot will search the `/.github/workflows` directory, as well as the `action.yml/action.yaml` file from the root directory." [3-b][5]
- 지원 범위: `owner/repo@ref` 형식만 다룬다. 로컬 액션(`./.github/actions/…`)과 `docker://`는 다루지 않는다 [5].
- 메이저 태그: 코어는 "Only consider tags with the same precision as the pinned ref, so a `v1` style pin falls back to another major-only tag rather than being rewritten to a fully qualified version such as `v1.5.5`."라고 적는다 [9-k]. 그래서 `actions/checkout@v7`은 `@v8`이 생기면 `@v8`로 바뀐다(소스 해석).
- cooldown: 태그 날짜에 `default-days`만 적용한다. 날짜는 `git for-each-ref`의 `creatordate`로 읽는다 [9-k][9-l]. `v7`처럼 릴리스마다 옮겨 다는 태그는 날짜가 마지막으로 옮긴 때로 바뀔 수 있다. 그러면 패치가 자주 나오는 액션은 메이저 업데이트가 계속 미뤄질 수 있다(소스 해석, 확인하지 못함).
- `pnpm/action-setup@v6`은 `package.json`의 `packageManager`를 읽으므로 Dependabot이 액션을 올려도 pnpm 버전은 바뀌지 않는다 [16]. pnpm 자신은 잠금 파일 첫 문서(Dependabot이 읽지 않음)에만 있어서 Dependabot이 pnpm 버전을 올리는 PR은 오지 않을 것이다 [9-f](소스 해석).

## 5. 덤 (질문 5)

- `open-pull-requests-limit`: "If five pull requests with version updates are open, no further pull requests are raised". 보안 업데이트는 "a separate, fixed limit of 10". 0으로 두면 그 생태계의 버전 업데이트를 잠시 멈출 수 있다 [3-d].
- `groups` [3-c][4]: `groups.<이름>` 아래에 `applies-to`(`version-updates` 기본 | `security-updates`), `dependency-type`(`development` | `production`, npm 지원), `patterns`·`exclude-patterns`(`*`), `update-types`(`major` | `minor` | `patch`)를 쓴다. 의존성은 처음 맞는 그룹에 들어가고, 어느 그룹에도 맞지 않으면 따로 PR이 된다. 문서 예시: `update-types: ["minor", "patch"]`.
- Dependabot PR에서 도는 워크플로 [6]: `push`·`pull_request`·`pull_request_review`·`pull_request_review_comment`로 시작한 실행은 "treated as if they were opened from a repository fork". 그래서 읽기 전용 `GITHUB_TOKEN`을 받고, Actions 시크릿 대신 Dependabot 시크릿만 받는다. Dependabot 브랜치는 같은 저장소에 있으므로 `check.yml`의 `pull_request`가 돈다. 시크릿과 쓰기 권한이 필요 없으니 그대로 통과해야 한다(소스 해석).
- Dependabot은 Actions 정책이나 꺼 둔 Actions와 상관없이 Actions에서 돈다 [6].

## 6. 그 밖에 열려 있는 pnpm 관련 문제 (2026-12-13 기준)

- #17205(열림)와 수정 PR #17207(열림): 단독 프로젝트에서 `pnpm update … -r`이 잠금 파일을 바꾸지 않는다. pnpm 9~11에서 재현됐고 pnpm 12.26.0에서는 된다고 한다. 주로 전이 의존성 보안 업데이트에 해당한다 [11-c]. 12.23.0은 시험되지 않았다.
- 보안 업데이트 쪽에도 열린 이슈가 있다: #16434(여러 major로 잠긴 전이 의존성), #16915·#17110(전이 의존성과 `minimumReleaseAge`) [11-d]. 이 저장소는 보안 업데이트가 꺼져 있다 [16].

## 확인하지 못한 것

- Dependabot을 실제로 켰을 때 #17187처럼 pnpm 12.23.0을 내려받지 못하는지.
- GitHub가 운영하는 updater 이미지의 현재 커밋과 이미지 속 pnpm 버전. 소스 `main`은 12.22.0이다.
- pnpm 12.23.0의 `--lockfile-only`에서 루트 `postinstall`이 도는지. 소스에서 해당 분기를 찾지 못했다.
- 보안 PR이 CI의 잠금 파일 검사(`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`)에서 실제로 실패하는지.
- 옮겨 다는 메이저 태그(`v7`)의 cooldown 날짜가 실제로 어떻게 잡히는지.

## 참고 자료

**[1] GitHub Docs, "Supported ecosystems and repositories"**: https://docs.github.com/en/code-security/reference/supply-chain-security/supported-ecosystems-and-repositories (2026-12-13에 읽음). 원본은 github/docs `9fb65586` `data/reusables/dependabot/supported-package-managers.md` 32·39·47·226–240행과 `data/features/dependabot-npm12-pnpm11-pnpm12-bun14.yml`이다.

**[2] GitHub Changelog, "Dependabot now supports npm 12, pnpm 11 and 12, and Bun 1.4"** (2026-10-20): https://github.blog/changelog/2026-10-20-dependabot-now-supports-npm-12-pnpm-11-and-12-and-bun-1-4/

**[3] GitHub Docs, "Dependabot options reference"**: https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference (원본 github/docs `9fb65586` `content/code-security/reference/supply-chain-security/dependabot-options-reference.md`)

- [3-a] `cooldown` 183–292행, `data/features/dependabot-cooldown-default-days.yml`, `data/reusables/dependabot/default-cooldown-period.md`
- [3-b] `directories` or `directory` 294–308행
- [3-c] `groups` 314–386행
- [3-d] `open-pull-requests-limit` 535–552행
- [3-e] `schedule`(`interval`, `day`, `time`, `timezone`) 779–858행

**[4] GitHub Docs, "Optimizing the creation of pull requests for Dependabot version updates"**: https://docs.github.com/en/code-security/tutorials/secure-your-dependencies/optimizing-pr-creation-version-updates. cooldown은 59–107행이고, 그룹 예시는 `data/reusables/dependabot/dependabot-version-updates-groups-yaml-example.md`다.

**[5] GitHub Docs, "Auto-update actions"**: https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/auto-update-actions. 주의 사항은 `data/reusables/actions/dependabot-version-updates-actions-caveats.md`에 있다.

**[6] GitHub Docs, "Troubleshooting Dependabot on GitHub Actions"**: https://docs.github.com/en/code-security/reference/supply-chain-security/troubleshoot-dependabot/dependabot-on-actions (`data/reusables/dependabot/dependabot-on-actions-troubleshooting-workflows.md`). "Automating Dependabot with GitHub Actions"의 IMPORTANT 상자도 봤다.

**[7] GitHub Docs**: "Managing pull requests for dependency updates"(`manage-dependabot-prs.md` 37행)와 "Dependabot pull request comment commands"(`@dependabot rebase`)

**[8] GitHub Docs, "Viewing Dependabot job logs"**: https://docs.github.com/en/code-security/how-tos/view-and-interpret-data/view-dependabot-logs

**[9] dependabot-core `main` `f74bba03`** (2026-12-12): https://github.com/dependabot/dependabot-core/tree/f74bba03ecae4fef1b74d23fdb0387ef7cd2d0dc

- [9-a] `npm_and_yarn/Dockerfile` 9행(`PNPM_VERSION=12.22.0`), 34행(`NODE_USE_ENV_PROXY=1`), 58행(Corepack 설치), Node 24
- [9-b] `npm_and_yarn/lib/dependabot/npm_and_yarn/pnpm_package_manager.rb`(`SUPPORTED_VERSIONS` 7–12)
- [9-c] `…/package_manager.rb` `detect_package_manager` 99행, `setup` 293행, `install` 479행, `requested_version` 535행
- [9-d] `…/helpers.rb` 145행(`PNPM_MIN_DEFAULT_LOCKFILE_VERSION`), 251행(`pnpm_release_age_policies`), 508행(`node_env`), 930행(`run_selected_pnpm`), 960행(`matching_pnpm_major`), 1080행(`package_manager_install`)
- [9-e] `npm_and_yarn/helpers/corepack-runtime.js`
- [9-f] `npm_and_yarn/helpers/lib/pnpm/lockfile-parser.ts` 57–58·96행
- [9-g] `…/file_updater/pnpm_lockfile_updater.rb` 112–135행(옵션 상수), 511행(`update … --lockfile-only --no-save -r`), 630행(`install --lockfile-only`), 660행(나이 제한), 783·837행(보안 업데이트 `0`, 높은 쪽 우선)
- [9-h] `…/file_updater.rb` 496행(`cooldown_release_age_days`: 가장 작은 일수, `exclude`면 생략)
- [9-i] `…/update_checker.rb` 660행(`apply_pnpm_minimum_release_age`)
- [9-j] `updater/lib/dependabot/job.rb` 43행(`DEFAULT_COOLDOWN_DAYS = 3`), `updater/lib/dependabot/job/cooldown_definition.rb`, `common/lib/dependabot/package/release_cooldown_options.rb` 37–39행
- [9-k] `github_actions/lib/dependabot/github_actions/update_checker/latest_version_finder.rb` 204행(`cooldown_filter`, 같은 자릿수 태그), 380행(`default_days`만 사용)
- [9-l] `common/lib/dependabot/git_metadata_fetcher.rb` 359행(`%(creatordate:iso)`)

**[10] dependabot-core PR**: #16169(2026-09-15 병합), #16170(2026-09-15 병합), #16513(2026-10-09 병합), #16757(2026-11-05 병합), #16996(2026-11-25 병합). https://github.com/dependabot/dependabot-core/pull/<번호>

**[11] dependabot-core 이슈** (2026-12-13에 읽음, 모두 열림)

- [11-a] #17187 "pinned pnpm 12 version that isn't baked into the image fails to download" (2026-12-09)
- [11-b] #17068 "PNPM fails to load due to signature issue when not baked-in dependabot pnpm version" (2026-11-30)
- [11-c] #17205 (2026-12-09), 수정 PR #17207
- [11-d] #16434, #16915, #17110

**[12] dependabot-core 릴리스** v0.408.0 (2026-12-07): https://github.com/dependabot/dependabot-core/releases/tag/v0.408.0

**[13] pnpm 문서 12.x** (pnpm.io, 저장소 pnpm/pnpm.io `27a5c5c`, `docs-sync.json` 기준 12.29.0)

- [13-a] https://pnpm.io/settings/build (`strictDepBuilds`, `allowBuilds`)
- [13-b] https://pnpm.io/settings/dependency-resolution (`minimumReleaseAge`, `minimumReleaseAgeStrict`, `trustLockfile`)
- [13-c] https://pnpm.io/cli/install, https://pnpm.io/cli/update (`--lockfile-only`)
- [13-d] https://pnpm.io/continuous-integration (CI의 잠금 파일 검사 기록)
- [13-e] pnpm 저장소 `v12.23.0` `pnpm/docs/errors.md` 34–38행(`ERR_PNPM_IGNORED_BUILDS`)

**[14] pnpm `v12.23.0` 소스** (태그 → `2939f382`, 2026-11-22): https://github.com/pnpm/pnpm/tree/v12.23.0

- [14-a] `pnpm/crates/package-manager/src/install_with_fresh_lockfile/materialization.rs` 165–189행
- [14-b] `pnpm/crates/config/src/settings.rs` 1628–1634행

**[15] pnpm 릴리스**: v12.22.0(2026-11-17), v12.23.0(2026-11-22), v12.29.0(2026-12-10), v13.0.0-alpha.0(2026-12-11). https://github.com/pnpm/pnpm/releases

**[16] 이 저장소**: `package.json`, `pnpm-lock.yaml`(1–11행, 177–180행), `pnpm-workspace.yaml`, `.github/workflows/check.yml`. `gh api repos/cjhmoves33/tasker` 결과는 공개 저장소이고 `dependabot_security_updates: disabled`다(2026-12-13).
