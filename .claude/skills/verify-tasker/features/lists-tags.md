# 리스트와 태그 만들기·이름 바꾸기

사이드바의 리스트 추가(+)로 리스트를 만들고, 리스트 범위의 머리글에서 이름을 바꾼다. 태그는 할 일에 붙일 때 생기고, 사이드바 태그 줄의 메뉴(…)에서 이름을 바꾸거나 지운다. 업무 만들기는 [quick-add.md](quick-add.md)의 여정 3에 있다.

- 명세: `docs/spec-v1.md` 3장 "화면", `docs/spec-v2.md` "범위와 사이드바"
- 코드: `src/renderer/src/views/Sidebar.tsx`(리스트 추가, `TagRow`), `src/renderer/src/views/ChecklistView.tsx`(리스트 머리글), 도메인 `area.*`·`tag.rename`·`tag.delete`

## 여정 1: 리스트를 만들고 이름 바꾸기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/lists-tags/list-create-rename \
  'click-label:리스트 추가' 'type:개인' 'key:Enter' \
  'data:d.areas.some((a) => a.name === "개인")' 'see:개인' 'shot:만든뒤' \
  'click-text:샵바이' 'click-label:이름 바꾸기' 'key:Meta+KeyA' 'type:샵바이 운영' 'key:Enter' \
  'data:d.areas.some((a) => a.name === "샵바이 운영") && !d.areas.some((a) => a.name === "샵바이")' 'see:샵바이 운영' 'shot:바꾼뒤'
```

보여야 할 것: 사이드바 리스트 끝에 "개인"이 생기고, "샵바이" 리스트의 머리글과 사이드바 이름이 "샵바이 운영"으로 바뀐다.

## 여정 2: 태그 이름 바꾸기

```bash
node .claude/skills/verify-tasker/driver.mjs out/verify/lists-tags/tag-rename \
  'hover-text:회의' "click-label:'회의' 태그 메뉴" 'click-label:이름 바꾸기' \
  'key:Meta+KeyA' 'type:미팅' 'key:Enter' \
  'data:d.tags.some((t) => t.name === "미팅") && !d.tags.some((t) => t.name === "회의")' 'see:#미팅' 'shot:바꾼뒤'
```

보여야 할 것: 사이드바 태그 줄과 할 일 줄의 태그(#미팅)가 함께 바뀐다. 태그를 단 할 일 수(3)는 그대로다.

## 함정

- 태그 메뉴 단추는 마우스를 올리거나 키보드로 줄에 닿아야 생긴다([tag-row.md](tag-row.md)). 먼저 `hover-text`로 줄에 올린다.
- `click-label:'회의' 태그 메뉴`처럼 이름에 작은따옴표가 있으면 단계 전체를 큰따옴표로 감싼다.
