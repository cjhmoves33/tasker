import { defineTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral'

/**
 * Tasker 테마: neutral 테마에 앱 전체에 걸친 모양 몇 가지만 더한다(AGENTS.md: 공통 변경은 화면이 아니라 테마에서).
 * 고친 뒤 `npx astryx theme build src/themes/tasker/taskerTheme.ts`로 다시 빌드한다.
 */
export const taskerTheme = defineTheme({
  name: 'tasker',
  extends: neutralTheme,
  components: {
    // 세그먼트 선택 표시(우선순위, 메모 편집·보기). neutral은 선택 칸 배경이 트랙과 거의 같아(다크 1.06:1, 라이트 1.14:1)
    // 무엇이 골라졌는지 안 보인다. 선택 칸에 컨트롤 테두리 색(트랙과 3:1 이상)의 테두리를 안쪽으로 둘러 표시한다
    'segmented-control-item': {
      selected: { boxShadow: 'inset 0 0 0 1px var(--color-border-control)' },
    },
    // 목록 줄(List·ListItem이 그리는 Item)의 키보드 포커스 고리를 줄 안쪽에 그린다(2026-12-11 UI 점검 D3).
    // 바깥에 그리면 목록이 줄의 좌우를 잘라 위아래 선 두 줄만 남아 구분선처럼 보인다. 고리 두께만큼 안으로 들인다
    item: {
      base: { outlineOffset: 'calc(-1 * var(--focus-outline-width))' },
    },
  },
})
