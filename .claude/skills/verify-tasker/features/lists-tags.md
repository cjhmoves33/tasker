# 리스트와 태그 만들기·이름 바꾸기, 태그 지우기

사이드바의 리스트 추가(+)로 리스트를 만들고, 리스트 범위의 머리글에서 이름을 바꾼다. 태그는 할 일에 붙일 때 생기고, 사이드바 태그 줄의 메뉴(…)에서 이름을 바꾸거나 지운다. 태그를 지우면 확인창을 띄우고, 태그는 할 일에서 떨어지기만 하고 할 일은 남는다. 그 태그 범위를 보고 있었으면 오늘 범위로 간다. 업무 만들기는 [quick-add.md](quick-add.md)의 시나리오 3에 있다.

- 명세: `docs/spec-v1.md` 3장 "화면", `docs/spec-v2.md` "범위와 사이드바"·사용자 이야기 27
- 코드: `src/renderer/src/views/Sidebar.tsx`(리스트 추가, `TagRow`), `src/renderer/src/views/ChecklistView.tsx`(리스트 머리글), 도메인 `area.*`·`tag.rename`·`tag.delete`

## 시나리오 1: 리스트를 만들고 이름 바꾸기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/lists-tags/list-create-rename \
  'click-label:리스트 추가' 'type:개인' 'key:Enter' \
  'data:d.areas.some((a) => a.name === "개인")' 'see:개인' 'shot:만든뒤' \
  'click-text:샵바이' 'click-label:이름 바꾸기' 'key:Meta+KeyA' 'type:샵바이 운영' 'key:Enter' \
  'data:d.areas.some((a) => a.name === "샵바이 운영") && !d.areas.some((a) => a.name === "샵바이")' 'see:샵바이 운영' 'shot:바꾼뒤'
```

보여야 할 것: 사이드바 리스트 끝에 "개인"이 생기고, "샵바이" 리스트의 머리글과 사이드바 이름이 "샵바이 운영"으로 바뀐다.

## 시나리오 2: 태그 이름 바꾸기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/lists-tags/tag-rename \
  'hover-text:회의' "click-label:'회의' 태그 메뉴" 'click-label:이름 바꾸기' \
  'key:Meta+KeyA' 'type:미팅' 'key:Enter' \
  'data:d.tags.some((t) => t.name === "미팅") && !d.tags.some((t) => t.name === "회의")' 'see:#미팅' 'shot:바꾼뒤'
```

보여야 할 것: 사이드바 태그 줄과 할 일 줄의 태그(#미팅)가 함께 바뀐다. 태그를 단 할 일 수(3)는 그대로다.

## 시나리오 3: 보던 태그를 지우고 ⌘Z

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/lists-tags/tag-delete \
  'click-text:회의' 'see:#회의' "click-label:'회의' 태그 메뉴" 'click-label:삭제' \
  "see:'회의' 태그를 삭제할까요?" 'see:이 태그가 붙어 있던 할 일은 그대로 남습니다.' 'wait:800' 'shot:확인창' \
  'click:dialog[open] button[data-variant=destructive]' \
  'data:!d.tags.some((t) => t.name === "회의") && d.tasks.every((t) => !t.tagIds.includes("g1")) && d.tasks.filter((t) => ["리뷰 회의", "스탠드업", "주간 보고 작성", "결제 실패 문구 정리"].includes(t.title) && t.deletedAt === null).length === 4' \
  'check:[...document.querySelectorAll("h1, h2, h3, h4")].some((h) => h.innerText === "오늘")' 'not-see:#회의' 'see:리뷰 회의' 'shot:지운뒤' \
  'key:Meta+KeyZ' \
  'data:d.tags.some((t) => t.id === "g1" && t.name === "회의") && d.tasks.filter((t) => t.tagIds.includes("g1")).length === 4' \
  'see:#회의' 'shot:실행취소뒤'
```

보여야 할 것: `확인창.png`에 "'회의' 태그를 삭제할까요?"와 "태그만 삭제되고, 이 태그가 붙어 있던 할 일은 그대로 남습니다. ⌘Z로 실행 취소할 수 있습니다.", 빨간 [삭제]가 있다. 지우면 오늘 범위로 가고, 사이드바 태그 구역에서 "회의"가 빠지며, "리뷰 회의"·"스탠드업"·"주간 보고 작성" 줄에서 `#회의`만 없어진다. ⌘Z로 태그와 붙임 네 개(완료한 "결제 실패 문구 정리" 포함)가 돌아온다. 범위는 오늘에 머문다.

## 함정

- 태그 메뉴 단추는 마우스를 올리거나 키보드로 줄에 닿아야 생긴다([tag-row.md](tag-row.md)). 먼저 `hover-text`나 `click-text`로 줄에 올린다.
- 확인창의 [삭제]와 메뉴의 "삭제"는 글자가 같다. 확인창의 단추는 `click:dialog[open] button[data-variant=destructive]`로 누른다.
- `click-label:'회의' 태그 메뉴`처럼 이름에 작은따옴표가 있으면 단계 전체를 큰따옴표로 감싼다.
