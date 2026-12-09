import { pathToFileURL } from 'node:url'

/** 앱 화면이 어디서 오는지: 패키지 앱은 번들의 index.html, 개발 중에는 개발 서버 */
export type AppLocation = { indexFile: string; devUrl?: string }

function parse(url: string): URL | null {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

/**
 * 창이 머물러도 되는 주소인가. preload 브리지(window.tasker)는 창에 붙어 있어서,
 * 다른 출처로 이동하면 그 페이지도 데이터를 읽고 쓸 수 있게 된다. 그래서 앱 화면 외에는 막는다.
 */
export function isAppUrl(url: string, app: AppLocation): boolean {
  const target = parse(url)
  if (!target) return false
  if (app.devUrl) return target.origin === new URL(app.devUrl).origin
  return target.protocol === 'file:' && target.pathname === pathToFileURL(app.indexFile).pathname
}

/** 외부 브라우저로 넘길 주소. http·https만 정규화해서 돌려주고, 나머지 스킴은 null. */
export function externalUrl(url: string): string | null {
  const target = parse(url)
  return target && (target.protocol === 'https:' || target.protocol === 'http:') ? target.href : null
}
