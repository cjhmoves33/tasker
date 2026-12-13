# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

GitHub 저장소에 같은 이름의 라벨이 있다(2026-12-13에 만듦, `wontfix`는 GitHub 기본 라벨). 이슈 하나에 상태 라벨은 하나만 단다. 바꿀 때는 `gh issue edit <번호> --remove-label <옛 상태> --add-label <새 상태>`.

| Label in mattpocock/skills | Label in our tracker | Meaning                                |
| -------------------------- | -------------------- | -------------------------------------- |
| `needs-triage`             | `needs-triage`       | 사용자가 살펴보고 정해야 함            |
| `needs-info`               | `needs-info`         | 더 알아야 진행할 수 있음               |
| `ready-for-agent`          | `ready-for-agent`    | 명세가 다 되어 에이전트가 맡을 수 있음 |
| `ready-for-human`          | `ready-for-human`    | 사람이 해야 함(설치본 확인, 결정 등)   |
| `wontfix`                  | `wontfix`            | 하지 않음                              |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.
