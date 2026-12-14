# 상세 패널

체크리스트의 할 일을 누르면 오른쪽에 상세 패널이 열린다. 이름, 예정일, 시각, 반복, 우선순위, 태그, 메모를 고칠 수 있고, 고친 것은 바로 저장되며 ⌘Z로 실행 취소한다.

- 명세: `docs/spec-v1.md` 3장 "화면", 티켓 `.scratch/v3/issues/03-small-fixes.md`
- 코드: `src/renderer/src/views/DetailPanel.tsx`(`useDraft`), 도메인 `task.update`·`task.toggle`
- 고친 결함: 40c3ced. 시각 칸을 고친 뒤 ⌘Z를 여러 번 눌러야 했다(글자마다 실행 취소 단계). 40c3ced 이전의 `DetailPanel.tsx`로 되돌리면 시나리오 1의 마지막 `data:`가 실패한다. 한 번 실행 취소하면 "01:00"이 남는다(2026-12-13 확인)
- 고친 결함: #31. 메모 고치기가 거부돼도 메모 칸이 되돌아가지 않고 알림도 뜨지 않았다(`MemoEditor`가 거부 문구를 버림). 고치기 전 `DetailPanel.tsx`로 되돌리면 시나리오 4의 알림 `see:`가 실패하고 메모 칸에 "회의록 링크"가 남는다(2026-12-13 확인)
- 고친 결함: #35. 우선순위·리스트·업무 고르기, 체크, 복원, 확인 창, 쉬는 날 줄 단추는 거부돼도 아무것도 보이지 않았다(거부 문구를 버림). 고치기 전 코드(c347a52)로 빌드하면 시나리오 5의 `wait-for:`가 실패한다(2026-12-14 확인)

## 시나리오 1: 시각을 고치고 ⌘Z 한 번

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

## 시나리오 2: 반복 할 일을 끝내면 다음 할 일의 메모 체크 상자는 빈다

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/detail-panel/recurring-memo \
  'click-text:주간 보고 작성' 'click-label:메모' 'type:- [x] 초안 보내기' 'click-at:700,760' \
  'data:d.tasks.find((t) => t.title === "주간 보고 작성").memo === "- [x] 초안 보내기"' \
  'click-label:주간 보고 작성 완료' \
  'data:(ts => ts.length === 2 && ts.some((t) => t.completedAt && t.memo === "- [x] 초안 보내기") && ts.some((t) => !t.completedAt && t.memo === "- [ ] 초안 보내기"))(d.tasks.filter((t) => t.title === "주간 보고 작성"))' \
  'shot:완료뒤'
```

보여야 할 것: 끝낸 할 일의 메모는 체크된 채로 남고, 다음 주 같은 요일에 새로 생긴 할 일의 메모는 빈 상자다.

## 시나리오 3: 고치다가 다른 할 일을 누르기

이름과 시각을 고치고 Enter나 칸 밖을 누르지 않은 채 다른 할 일을 누른다. 고친 것은 앞의 할 일에 저장되고, 패널에는 새로 누른 할 일의 값이 바로 보인다. 새 할 일에 앞의 고친 값이 묻어가지 않는다(#11, #28).

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/detail-panel/edit-then-switch \
  'click-text:스탠드업' 'click-label:할 일 이름' 'key:Meta+KeyA' 'type:데일리 스탠드업' \
  'click-label:시각' 'key:Meta+KeyA' 'type:1' 'type:0' 'type::' 'type:0' 'type:0' 'shot:고치는중' \
  'click-text:리뷰 회의' \
  'data:d.tasks.find((t) => t.title === "데일리 스탠드업")?.time === "10:00" && d.tasks.find((t) => t.title === "리뷰 회의").time === "16:00"' \
  'check:(() => { const v = (l) => [...document.querySelectorAll("input")].find((i) => i.labels?.[0]?.innerText === l)?.value; return v("할 일 이름") === "리뷰 회의" && v("시각") === "16:00" })()' \
  'see:데일리 스탠드업' 'shot:바꾼뒤'
```

보여야 할 것: `고치는중.png`의 패널에 "데일리 스탠드업"과 10:00이 입력 중이고, `바꾼뒤.png`의 패널은 "리뷰 회의"와 16:00이며 목록의 그 줄은 "데일리 스탠드업 · 10:00"으로 바뀌어 있다.

## 시나리오 4: 거부된 메모 고치기는 되돌리고 알린다

메모 칸도 이름·시각 칸처럼 도메인이 고치기를 거부하면 원래 값으로 돌아가고 "… 원래대로 돌렸습니다." 알림이 뜬다(`docs/design/modules.md` 4장, #31). 화면에서 메모 고치기가 거부되는 일은 드물어서 거부되는 데이터를 가져온다. 가져오기 검사(`dataProblem`)는 할 일이 가리키는 업무가 있는지만 보고 휴지통에 있는지는 보지 않는다. 그래서 업무만 휴지통에 있고 그 할 일은 밖에 있는 백업 파일을 가져올 수 있고, 그 할 일을 고치면 `task.update`가 "not-found"로 거부한다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/detail-panel/memo-rejected \
  --file-dialog=out/verify/detail-panel/memo-rejected/backup.json \
  'main:((fs, path) => { const d = JSON.parse(fs.readFileSync(path.join(process.env.TASKER_DATA_DIR, "data.json"), "utf8")); d.projects.find((p) => p.name === "결제 페이지 리뉴얼").deletedAt = "2026-12-12T09:00:00"; fs.writeFileSync(process.env.TASKER_FILE_DIALOG, JSON.stringify(d)); return true })(require("node:fs"), require("node:path"))' \
  'menu:가져오기…' 'see:백업 파일의 데이터로 바꿀까요?' 'click-label:가져오기' 'see:가져왔습니다' \
  'click-text:스탠드업' 'click-label:메모' 'type:회의록 링크' 'click-at:700,760' \
  'see:이미 삭제되어 찾을 수 없습니다. 원래대로 돌렸습니다.' \
  'check:[...document.querySelectorAll("textarea")].find((t) => t.labels?.[0]?.textContent === "메모")?.value === ""' \
  'data:d.tasks.find((t) => t.title === "스탠드업").memo === ""' 'shot:거부뒤'
```

보여야 할 것: `거부뒤.png`에 "이미 삭제되어 찾을 수 없습니다. 원래대로 돌렸습니다." 알림이 뜨고, 메모 칸은 입력한 "회의록 링크" 없이 빈 칸(자리 표시 글자)으로 돌아와 있다.

## 시나리오 5: 거부된 우선순위 고르기는 칸 아래에 보인다

글자 칸이 아닌 고르기(우선순위·리스트·업무), 체크, 확인 창도 거부되면 그 문구를 보인다. 칸이 있으면 칸 아래에, 없으면 오류 안내로 보인다(#35). 시나리오 4와 같은 데이터를 가져와 "스탠드업"의 고치기가 "not-found"로 거부되게 하고, 우선순위를 높음으로 고른다.

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/detail-panel/priority-rejected \
  --file-dialog=out/verify/detail-panel/priority-rejected/backup.json \
  'main:((fs, path) => { const d = JSON.parse(fs.readFileSync(path.join(process.env.TASKER_DATA_DIR, "data.json"), "utf8")); d.projects.find((p) => p.name === "결제 페이지 리뉴얼").deletedAt = "2026-12-12T09:00:00"; fs.writeFileSync(process.env.TASKER_FILE_DIALOG, JSON.stringify(d)); return true })(require("node:fs"), require("node:path"))' \
  'menu:가져오기…' 'see:백업 파일의 데이터로 바꿀까요?' 'click-label:가져오기' 'see:가져왔습니다' \
  'click-text:스탠드업' 'click:[aria-label="우선순위"] [role=radio]' \
  'wait-for:[...document.querySelectorAll("*")].some((e) => e.childElementCount === 0 && e.textContent === "이미 삭제되어 찾을 수 없습니다." && document.querySelector("[aria-label=\"우선순위\"]").compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)' \
  'check:document.querySelector("[aria-label=\"우선순위\"] [aria-checked=true]")?.textContent === "없음"' \
  'data:d.tasks.find((t) => t.title === "스탠드업").priority === "none"' 'shot:거부뒤'
```

보여야 할 것: `거부뒤.png`의 우선순위 칸 아래에 "이미 삭제되어 찾을 수 없습니다."가 오류 색으로 보이고, 우선순위는 없음 그대로다. 같은 문구가 반복 칸 설명(반복할 수 없는 까닭)에도 있어서 `see:`로는 가려지지 않는다. 그래서 `wait-for:`는 우선순위 칸보다 뒤에 있는 문구를 찾는다.

## 함정

- 칸 밖을 누를 때는 빈 자리(`click-at:700,760`, 목록 아래)를 누른다. 다른 입력칸을 누르면 ⌘Z가 앱 데이터가 아니라 그 칸의 글자 입력을 실행 취소한다.
- `key:Meta+KeyA`는 macOS의 전체 선택 명령을 함께 보낸다(드라이버의 `EDIT_COMMANDS`). 다른 편집 단축키는 아직 없다.
