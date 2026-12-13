# 상세 패널

체크리스트의 할 일을 누르면 오른쪽에 상세 패널이 열린다. 이름, 예정일, 시각, 반복, 우선순위, 태그, 메모를 고칠 수 있고, 고친 것은 바로 저장되며 ⌘Z로 되돌린다.

- 명세: `docs/spec-v1.md` 3장 "화면", 티켓 `.scratch/v3/issues/03-small-fixes.md`
- 코드: `src/renderer/src/views/DetailPanel.tsx`(`useDraft`), 도메인 `task.update`·`task.toggle`
- 고친 결함: 40c3ced. 시각 칸을 고친 뒤 ⌘Z를 여러 번 눌러야 했다(글자마다 실행 취소 단계). 40c3ced 이전의 `DetailPanel.tsx`로 되돌리면 여정 1의 마지막 `data:`가 실패한다. 한 번 되돌리면 "01:00"이 남는다(2026-12-13 확인)

## 여정 1: 시각을 고치고 ⌘Z 한 번

글자를 하나씩 넣어 사람이 치는 것처럼 고친다. 칸 밖을 누르면 바뀐 시각이 저장되고, ⌘Z 한 번에 처음 시각으로 돌아온다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/detail-panel/time-undo \
  'click-text:스탠드업' 'click-label:시각' 'key:Meta+KeyA' \
  'type:1' 'type:0' 'type::' 'type:0' 'type:0' 'click-at:700,760' \
  'data:d.tasks.find((t) => t.title === "스탠드업").time === "10:00"' 'shot:고친뒤' \
  'key:Meta+KeyZ' \
  'data:d.tasks.find((t) => t.title === "스탠드업").time === "09:30"' \
  'check:[...document.querySelectorAll("input")].find((i) => i.labels?.[0]?.innerText === "시각")?.value === "09:30"' 'shot:되돌린뒤'
```

보여야 할 것: `고친뒤.png`의 시각 칸과 목록 줄이 10:00이고, `되돌린뒤.png`에서 둘 다 09:30이다.

## 여정 2: 반복 할 일을 끝내면 다음 할 일의 메모 체크 상자는 빈다

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/detail-panel/recurring-memo \
  'click-text:주간 보고 작성' 'click-label:메모' 'type:- [x] 초안 보내기' 'click-at:700,760' \
  'data:d.tasks.find((t) => t.title === "주간 보고 작성").memo === "- [x] 초안 보내기"' \
  'click-label:주간 보고 작성 완료' \
  'data:(ts => ts.length === 2 && ts.some((t) => t.completedAt && t.memo === "- [x] 초안 보내기") && ts.some((t) => !t.completedAt && t.memo === "- [ ] 초안 보내기"))(d.tasks.filter((t) => t.title === "주간 보고 작성"))' \
  'shot:완료뒤'
```

보여야 할 것: 끝낸 할 일의 메모는 체크된 채로 남고, 다음 주 같은 요일에 새로 생긴 할 일의 메모는 빈 상자다.

## 함정

- 칸 밖을 누를 때는 빈 자리(`click-at:700,760`, 목록 아래)를 누른다. 다른 입력칸을 누르면 ⌘Z가 그 칸의 글자를 되돌린다.
- `key:Meta+KeyA`는 macOS의 전체 선택 명령을 함께 보낸다(드라이버의 `EDIT_COMMANDS`). 다른 편집 단축키는 아직 없다.
