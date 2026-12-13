import type { Overrides, ProviderMessagesByLocale } from "@astryxdesign/core/i18n";
import koKR from "@astryxdesign/core/locales/ko-KR.generated.js";

// Astryx 컴포넌트가 스스로 쓰는 문구(닫기 버튼, 입력 오류, 빈 결과 등). 앱 문구는 각 화면이 쓴다.
// 문구집(ko-KR)이 없으면 Astryx 기본 영어가 나온다(npx astryx docs internationalization).

export const ASTRYX_LOCALE = "ko-KR";

export const ASTRYX_MESSAGES: ProviderMessagesByLocale = { [ASTRYX_LOCALE]: koKR };

/**
 * 문구집에 없는 키와 앱에 맞게 바꾼 문구. 이 앱이 쓰는 컴포넌트의 것만 채운다.
 * 빠진 키는 영어로 떨어진다(@astryxdesign/core/locales/en.json과 ko-KR.json을 견줘 찾음, v0.7.21).
 * ICU 문법이라 작은따옴표(')는 이스케이프 문자다. 따옴표는 큰따옴표를 쓴다.
 */
export const ASTRYX_OVERRIDES: Overrides = {
  [ASTRYX_LOCALE]: {
    // 검색 팔레트 아래 안내(문구집: 탐색 · 선택 · 닫기). 고르면 상세를 연다
    "@astryx.commandPalette.footer.navigate": "이동",
    "@astryx.commandPalette.footer.select": "열기",
    "@astryx.commandPalette.footer.close": "닫기",

    // 날짜·시각 입력 오류. "달력에 없는 날짜"는 앱 오류 문구(format.ts invalid-date)와 맞춘다.
    // 고치는 법을 함께 말한다(문구집: 유효하지 않은 날짜/시간)
    "@astryx.dateInput.invalidDate": "없는 날짜입니다. 달력에서 고르세요",
    "@astryx.timeInput.invalidTime": "시각은 09:30처럼 입력하세요",
    "@astryx.dateInput.nonexistentDate":
      "{named, select, yes {달력에 없는 날짜입니다({calendar})} other {달력에 없는 날짜입니다}}",
    "@astryx.dateInput.outOfRangeDate":
      "{bounds, select, both {{min}부터 {max}까지의 날짜를 고르세요} min {{min} 이후 날짜를 고르세요} max {{max} 이전 날짜를 고르세요} other {고를 수 있는 날짜를 고르세요}}",
    "@astryx.dateInput.formatHint": "예: {example}",
    "@astryx.dateInput.calendarDescription": "{calendar} 날짜",

    // 태그 칸(Tokenizer는 이 앱에서 태그에만 쓴다)
    "@astryx.tokenizer.create": '새 태그 "{value}" 만들기',
    "@astryx.tokenizer.overflowCount": "+{count, number}개",
    "@astryx.tokenizer.search": "{label} 찾기",
    "@astryx.tokenizer.searchPlaceholder": "찾기…",
    "@astryx.tokenizer.noResultsDescription": "다른 이름으로 찾아보세요.",
    "@astryx.tokenizer.add": "추가",
    "@astryx.tokenizer.addValue": "{value} 추가",
    "@astryx.tokenizer.done": "완료",
    "@astryx.tokenizer.save": "저장",
    "@astryx.tokenizer.selectionLimit": "최대 {count, number}개까지 고를 수 있습니다",
    "@astryx.tokenizer.discardChangesTitle": "바꾼 내용을 버릴까요?",
    "@astryx.tokenizer.discardChangesDescription": "{label}에서 바꾼 내용이 아직 저장되지 않았습니다.",
    "@astryx.tokenizer.keepEditing": "계속 고치기",
    "@astryx.tokenizer.discardChanges": "버리기",
    "@astryx.tokenizer.clearAllTitle": "고른 항목을 모두 뺄까요?",
    "@astryx.tokenizer.clearAllDescription": "{label}에서 고른 항목을 모두 뺍니다.",
    "@astryx.tokenizer.nothingToClear": "고른 항목 없음",
    "@astryx.tokenizer.allRemoved": "모두 뺐습니다",
    "@astryx.tokenizer.selectedCount": "{count, number}개 고름",
    "@astryx.tokenizer.clearSelection": "고른 것 지우기",

    // 켜기 칸이 바꾸는 동안 화면 낭독기가 읽는 말(설정 "맥 켤 때 자동 실행", v3). 문구집에 없어 "Loading"으로 읽혔다
    "@astryx.switch.loading": "바꾸는 중",

    "@astryx.typeahead.selectionCleared": "{label} 지움",
    "@astryx.field.labelTooltip": "{label} 도움말",
    "@astryx.field.errorFallback": "올바르지 않은 값입니다",
    "@astryx.numberInput.invalidNumber": "숫자를 입력하세요",
    "@astryx.inputClearButton.tooltip": "지우기",
    "@astryx.infoTip.label": "도움말",
    "@astryx.scrollRegion.label": "내용",
    "@astryx.searchField.cancel": "취소",
    "@astryx.markdownHeadingLinks.copy": "{heading} 링크 복사",
    "@astryx.markdownHeadingLinks.copied": "링크를 복사했습니다",
    "@astryx.markdownHeadingLinks.copyFailed": "클립보드에 복사하지 못했습니다.",

    // 키 이름(검색 팔레트 아래 안내의 키 모양을 화면 낭독기가 읽는 이름)
    "@astryx.kbd.key.up": "위쪽 화살표",
    "@astryx.kbd.key.down": "아래쪽 화살표",
    "@astryx.kbd.key.left": "왼쪽 화살표",
    "@astryx.kbd.key.right": "오른쪽 화살표",
    "@astryx.kbd.key.enter": "리턴",
    "@astryx.kbd.key.escape": "이스케이프",
    "@astryx.kbd.key.command": "커맨드",
    "@astryx.kbd.key.control": "컨트롤",
    "@astryx.kbd.key.shift": "시프트",
    "@astryx.kbd.key.alt": "옵션",
    "@astryx.kbd.key.tab": "탭",
    "@astryx.kbd.key.backspace": "백스페이스",
    "@astryx.kbd.key.plus": "더하기",
  },
};
