import { redirectUri } from '../src/config.js'

describe('redirectUri', () => {
  const at = (path) => history.replaceState(null, '', path)

  it('is the folder URL with a trailing slash', () => {
    at('/calendar/')
    expect(redirectUri()).toBe(`${location.origin}/calendar/`)
  })

  it('strips a trailing index.html', () => {
    at('/calendar/index.html')
    expect(redirectUri()).toBe(`${location.origin}/calendar/`)
  })

  it('ignores the query string and hash', () => {
    at('/calendar/?code=abc#x')
    expect(redirectUri()).toBe(`${location.origin}/calendar/`)
  })

  it('works at the site root', () => {
    at('/')
    expect(redirectUri()).toBe(`${location.origin}/`)
  })
})
