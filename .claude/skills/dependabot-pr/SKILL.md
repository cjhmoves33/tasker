---
name: dependabot-pr
description: Dependabot PR을 병합할 수 있게 그 브랜치에서 시나리오 전체를 돌리고, 고쳐 쓰는 패키지의 수정이 아직 필요한지 보고, Astryx 묶음이면 테마를 다시 만든다. Dependabot PR을 병합하기 전이나 그 CI가 실패했을 때 쓴다.
---

# dependabot-pr

CI는 `pnpm check`만 돌고, Dependabot PR은 이 맥에서 push하지 않아 pre-push 훅의 시나리오 전체 확인을 거치지 않는다.

1. `gh pr checkout <번호>` 뒤 `pnpm install`.
2. 올리는 패키지를 `pnpm-workspace.yaml`의 `patchedDependencies`로 고쳐 쓰고 있으면, 그 주석의 이슈가 말하는 결함이 새 판에도 남았는지 새 판의 코드에서 본다. 고쳐졌으면 그 줄과 `patches/`의 수정 파일을 지운다. 남았는데 수정이 맞지 않아 설치가 `ERR_PNPM_PATCH_FAILED`로 실패하면 `pnpm patch`로 새 판에 다시 만든다. 바꿨으면 커밋하고, 어느 쪽이든 `fixes`에 그 이슈 번호가 있는 시나리오가 통과해야 한다.
3. Astryx 묶음(`astryx`)이면 `@astryxdesign/richtext`의 `peerDependencies`가 받는 Lexical 판을 보고, 지금 판이 거기서 벗어나면 `lexical`과 `@lexical/*`를 모두 그 판으로 올린다(Dependabot은 올리지 않는다). 이어서 `pnpm exec astryx upgrade --from <옛 버전> --apply`, `pnpm exec astryx theme build src/themes/tasker/taskerTheme.ts`, `pnpm exec astryx theme add tasker`(사용자 캐시에 잠금을 만들어 샌드박스 밖에서)를 돌려 커밋한다.
4. `pnpm verify`로 시나리오 전체를 통과시킨다. 2·3단계에서 커밋했으면 push한다.

CI 설치가 `ERR_PNPM_IGNORED_BUILDS`로 실패하면 새 설치 스크립트를 읽고 `pnpm-workspace.yaml`의 `allowBuilds`에 적은 커밋을 PR로 main에 넣은 뒤, Dependabot PR에 `@dependabot rebase` 댓글을 단다. Dependabot 브랜치에 직접 커밋하면 그 PR의 리베이스가 멈춘다.
