import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "@astryxdesign/richtext/richtext.css";

import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import { Theme } from "@astryxdesign/core/theme";
import { ToastViewport } from "@astryxdesign/core/Toast";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { defaultThemeSlug, themes } from "../../astryx-themes";
import { App } from "./app/App";
import { ASTRYX_LOCALE, ASTRYX_MESSAGES, ASTRYX_OVERRIDES } from "./app/astryxText";

const root = document.getElementById("root");
if (!root) throw new Error("index.html에 화면을 그릴 #root 요소가 없습니다");

createRoot(root).render(
  <StrictMode>
    <InternationalizationProvider locale={ASTRYX_LOCALE} messages={ASTRYX_MESSAGES} overrides={ASTRYX_OVERRIDES}>
      <Theme theme={themes[defaultThemeSlug]} mode="system">
        <ToastViewport position="bottomEnd" maxVisible={1}>
          <App />
        </ToastViewport>
      </Theme>
    </InternationalizationProvider>
  </StrictMode>,
);
