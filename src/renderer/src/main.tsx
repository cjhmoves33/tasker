import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";

import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import { Theme } from "@astryxdesign/core/theme";
import { ToastViewport } from "@astryxdesign/core/Toast";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// 앱 테마: neutral을 확장한 src/themes/tasker를 astryx theme build·theme add로 만든 모듈(테마·글꼴 CSS도 여기서 읽는다)
import { defaultThemeSlug, themes } from "../../astryx-themes";
import { App } from "./app/App";
import { ASTRYX_LOCALE, ASTRYX_MESSAGES, ASTRYX_OVERRIDES } from "./app/astryxText";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <InternationalizationProvider locale={ASTRYX_LOCALE} messages={ASTRYX_MESSAGES} overrides={ASTRYX_OVERRIDES}>
      <Theme theme={themes[defaultThemeSlug]} mode="system">
        {/* 삭제 안내 "삭제함 · [실행 취소]"가 화면 아래에 뜬다(useTrash) */}
        <ToastViewport position="bottomEnd" maxVisible={1}>
          <App />
        </ToastViewport>
      </Theme>
    </InternationalizationProvider>
  </StrictMode>,
);
