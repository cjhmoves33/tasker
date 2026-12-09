# Issue tracker: Local Markdown

이 레포의 명세와 티켓은 마크다운 파일로 두고 git에 커밋한다. 원격 저장소와 이슈 트래커는 없다.

## Conventions

- 명세: `docs/spec-<버전>.md` (예: `docs/spec-v2.md`). v1부터의 관례다.
- 티켓: `.scratch/<버전>/issues/<NN>-<slug>.md`. `01`부터 매기고, 티켓 하나에 파일 하나만 둔다.
- 상태: 티켓 맨 위 근처의 `Status:` 줄에 적는다(값은 `triage-labels.md`).
- 끝낸 티켓: `Status: done`으로 바꾸고, `## Comments` 아래에 커밋 해시를 적는다.
- 댓글과 경과는 파일 끝 `## Comments` 아래에 덧붙인다.

## When a skill says "publish to the issue tracker"

- 명세면 `docs/spec-<버전>.md`를 만들거나 고친다.
- 티켓이면 `.scratch/<버전>/issues/` 아래에 새 파일을 만든다.

## When a skill says "fetch the relevant ticket"

받은 경로나 번호로 그 파일을 읽는다.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a file with one **child** file per ticket.

- **Map**: `.scratch/<effort>/map.md` (the Notes / Decisions-so-far / Fog body).
- **Child ticket**: `.scratch/<effort>/issues/NN-<slug>.md`, numbered from `01`, with the question in the body. A `Type:` line records the ticket type (`research`/`prototype`/`grilling`/`task`); a `Status:` line records `claimed`/`resolved`.
- **Blocking**: a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every file it lists is `resolved`.
- **Frontier**: scan `.scratch/<effort>/issues/` for files that are open, unblocked, and unclaimed; first by number wins.
- **Claim**: set `Status: claimed` and save before any work.
- **Resolve**: append the answer under an `## Answer` heading, set `Status: resolved`, then append a context pointer (gist + link) to the map's Decisions-so-far in `map.md`.
