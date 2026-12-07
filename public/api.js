export const session = { user: null, csrfToken: null }

export async function api(path, { method = 'GET', body, retryCsrf = true } = {}) {
  const headers = { Accept: 'application/json' }
  if (method !== 'GET') headers['X-CSRF-Token'] = session.csrfToken || ''
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let response
  let data
  try {
    response = await fetch('/api' + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12000)
    })
    data = await response.json()
  } catch {
    const error = new Error('连接中断或超时，请重试。')
    error.uncertain = true
    throw error
  }
  if (data.code === 'CSRF' && retryCsrf) {
    const previousUserId = session.user?.id
    await refreshSession()
    if (session.user?.id !== previousUserId) {
      window.dispatchEvent(new Event('bbs:session-changed'))
      const error = new Error('账号已更换，请确认登录账号后再操作。')
      error.code = 'ACCOUNT_CHANGED'
      throw error
    }
    return api(path, { method, body, retryCsrf: false })
  }
  if (!response.ok) {
    const error = new Error(data.message || '操作暂未完成，请重试。')
    error.status = response.status
    error.code = data.code
    error.uncertain = response.status >= 500
    throw error
  }
  return data
}

export async function refreshSession() {
  Object.assign(session, await api('/session'))
}
