import { KINDS } from "./prompts.mjs";

const place = ({ file, line }) => (line === null ? file : `${file}:${line}`);
const list = (title, lines) => (lines.length === 0 ? [] : [`${title}:`, ...lines.map((line) => `  - ${line}`)]);

export function summaryOf(state) {
  const reviews = [...Map.groupBy(state.runs, (run) => run.kind)].map(([kind, runs]) => {
    const findings = state.findings.filter((finding) => finding.kind === kind);
    const count = (status) => findings.filter((finding) => finding.status === status).length;
    const reasons = [...new Map(runs.map(({ by, why }) => [`${by}: ${why}`, { by, why }])).values()];
    return {
      kind,
      reasons,
      times: runs.length,
      found: findings.length,
      fixed: count("fixed"),
      rebutted: count("rebutted"),
    };
  });
  const minor = state.findings
    .filter((finding) => finding.status === "open")
    .map(({ id, kind, file, line, title }) => ({ id, kind, file, line, title }));
  const rebutted = state.findings
    .filter((finding) => finding.status === "rebutted")
    .map(({ id, kind, file, line, title, reason }) => ({ id, kind, file, line, title, reason }));
  return {
    issues: state.issues.map(({ number }) => number),
    numbers: state.numbers,
    reviews,
    rebutted,
    minor,
    unclear: state.unclear,
    chooserFailed: state.chooserFailed,
    resumed: state.resumed,
    models: [...new Set(state.asks.flatMap((ask) => ask.models))],
    costUsd: Number(state.asks.reduce((sum, ask) => sum + ask.costUsd, 0).toFixed(2)),
  };
}

export function reviewReport(summary) {
  const { issues, reviews, rebutted, minor, unclear, chooserFailed, resumed, models, costUsd } = summary;
  const reviewLine = ({ kind, reasons, found, fixed, rebutted }) =>
    `${KINDS[kind].name}(${reasons.map(({ by, why }) => `${by}: ${why}`).join(" / ")}): 지적 ${found}, 고침 ${fixed}, 반박 ${rebutted}`;
  return [
    `PR 설명에 적을 리뷰 결과 (이슈 ${issues.length === 0 ? "없음" : issues.map((number) => `#${number}`).join(", ")}, ${models.join(", ")}, 예상 $${costUsd})`,
    ...list("리뷰", reviews.map(reviewLine)),
    ...list(
      "반박한 지적",
      rebutted.map((finding) => `[${finding.id}] ${place(finding)} ${finding.title} → ${finding.reason}`),
    ),
    ...list(
      "막지 않은 낮은 지적",
      minor.map((finding) => `[${finding.id}] ${place(finding)} ${finding.title}`),
    ),
    ...list(
      "판단 못 함(사용자가 볼 것)",
      unclear.map(({ file, name, reason }) => `${name} (${file}): ${reason}`),
    ),
    ...(chooserFailed === null ? [] : [`리뷰를 더 고르지 못해 규칙이 정한 것만 했다: ${chooserFailed}`]),
    ...(resumed === 0 ? [] : [`지적이 남아 멈춘 뒤 사용자가 이어 가게 한 횟수: ${resumed}`]),
  ].join("\n");
}
