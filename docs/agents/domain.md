# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root, or
- **`GLOSSARY-MAP.md`** at the repo root if it exists: it points at one `GLOSSARY.md` per context. Read each one relevant to the topic.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in. In multi-context repos, also check `src/<context>/docs/adr/` for context-scoped decisions.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

Single-context repo (most repos):

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

Multi-context repo (presence of `GLOSSARY-MAP.md` at the root):

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← system-wide decisions
└── src/
    ├── ordering/
    │   ├── GLOSSARY.md
    │   └── docs/adr/                  ← context-specific decisions
    └── billing/
        ├── GLOSSARY.md
        └── docs/adr/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## GLOSSARY의 `_검사_` 줄은 장치다

이 저장소의 GLOSSARY.md에는 용어 아래 `_검사_:` 줄이 있다. `pnpm check:terms`(`scripts/check-terms.mjs`)가 이 줄의 구절을 읽어 저장소 글에서 바로잡은 말이 다시 나오면 막는다. 용어집 형식 안내(`/domain-modeling`의 GLOSSARY-FORMAT)에 없는 줄이지만 지우지 않는다. 용어를 다듬거나 합칠 때는 `_검사_` 줄을 남기고, 용어를 지우거나 합치면 그 구절을 남는 용어의 `_검사_` 줄로 옮긴다. "개발" 절의 용어(시나리오)는 개발 용어지만 같은 까닭으로 둔다. `_검사_` 줄이 하나도 없을 때만 검사가 실패하므로, 몇 줄만 지우면 막던 말이 말없이 풀린다.

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_
