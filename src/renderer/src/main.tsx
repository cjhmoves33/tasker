import '@astryxdesign/theme-neutral/fonts.css'
import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import '@astryxdesign/theme-neutral/theme.css'

import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import { Theme } from '@astryxdesign/core/theme'
import { ToastViewport } from '@astryxdesign/core/Toast'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <InternationalizationProvider locale="ko-KR">
      <Theme theme={neutralTheme} mode="system">
        {/* 삭제 안내 "삭제함 · [실행 취소]"가 화면 아래에 뜬다(useTrash) */}
        <ToastViewport position="bottomEnd" maxVisible={1}>
          <App />
        </ToastViewport>
      </Theme>
    </InternationalizationProvider>
  </StrictMode>,
)
