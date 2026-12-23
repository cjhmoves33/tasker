/** Electron은 샌드박스 안에서 한 번 켜지기만 해도 그 뒤 2분쯤 같은 맥에서 새로 켜는 Electron까지 멈추게 한다 */
export function stopInSandbox() {
  if (process.env.SANDBOX_RUNTIME !== "1") return;
  console.error(
    "실패: 샌드박스 안이라 앱을 켜지 않았습니다. 여기서 켜면 앱이 바로 꺼지고, 다른 작업 폴더에서 켜는 앱까지 한동안 멈춥니다. " +
      "이 명령을 cd, 파이프, 리다이렉트, 앞에 붙인 환경 변수 없이 단독으로 다시 실행하세요.",
  );
  process.exit(1);
}
