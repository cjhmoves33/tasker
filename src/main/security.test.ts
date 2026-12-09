import { describe, expect, it } from 'vitest'
import { externalUrl, isAppUrl } from './security'

const packaged = { indexFile: '/Applications/Tasker.app/Contents/Resources/app.asar/out/renderer/index.html' }
const dev = { indexFile: '/repo/out/renderer/index.html', devUrl: 'http://localhost:5173' }

describe('앱 주소 판정', () => {
  it('패키지 앱에서는 번들의 index.html만 앱 주소로 본다(쿼리·해시는 무시)', () => {
    expect(isAppUrl('file:///Applications/Tasker.app/Contents/Resources/app.asar/out/renderer/index.html?state=%7B%7D', packaged)).toBe(true)
    expect(isAppUrl('file:///Applications/Tasker.app/Contents/Resources/app.asar/out/renderer/index.html#x', packaged)).toBe(true)
    expect(isAppUrl('file:///etc/passwd', packaged)).toBe(false)
    expect(isAppUrl('https://evil.example/', packaged)).toBe(false)
    expect(isAppUrl('HTTPS://evil.example/', packaged)).toBe(false)
  })

  it('개발 중에는 개발 서버와 같은 출처만 앱 주소로 본다', () => {
    expect(isAppUrl('http://localhost:5173/?state=1', dev)).toBe(true)
    expect(isAppUrl('http://localhost:5174/', dev)).toBe(false)
    expect(isAppUrl('http://evil.example/', dev)).toBe(false)
  })

  it('URL이 아닌 값은 앱 주소가 아니다', () => {
    expect(isAppUrl('', packaged)).toBe(false)
    expect(isAppUrl('not a url', packaged)).toBe(false)
  })
})

describe('외부 브라우저로 열 주소', () => {
  it('http·https만 대소문자 상관없이 정규화해서 돌려준다', () => {
    expect(externalUrl('https://example.com/a')).toBe('https://example.com/a')
    expect(externalUrl('HTTPS://Example.com/a')).toBe('https://example.com/a')
    expect(externalUrl('http://example.com')).toBe('http://example.com/')
  })

  it('그 밖의 스킴은 열지 않는다', () => {
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'mailto:a@b.c', 'smb://host/share', 'not a url']) {
      expect(externalUrl(url)).toBeNull()
    }
  })
})
