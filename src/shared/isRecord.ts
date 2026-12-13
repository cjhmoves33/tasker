/** 배열이 아닌 객체인지. 화면·파일에서 받은 값을 칸마다 확인하기 전에 본다(security.ts 메뉴 막대 내용, 도메인 dataProblem) */
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
