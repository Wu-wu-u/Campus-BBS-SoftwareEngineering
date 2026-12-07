import express from 'express'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { accounts } from './accounts.js'
import { authenticate, requireAdmin, requireSession, sessionCookies, token } from './access.js'
import { forum, unavailable } from './forum.js'
import { fields, flag, HttpError, id, requestKey, text, username } from './input.js'
import { moderation } from './moderation.js'
import { queries } from './queries.js'
import { rateLimit } from './rate-limit.js'

export async function createApp(pool, { origin, cursorSecret = token(), trustProxy, log = console } = {}) {
  if (!origin) throw new Error('APP_ORIGIN is required')
  const configured = new URL(origin)
  if (configured.origin !== origin || (configured.protocol !== 'https:' &&
      !(configured.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(configured.hostname)))) {
    throw new Error('APP_ORIGIN must be HTTPS or a local HTTP origin')
  }
  const app = express()
  app.disable('x-powered-by')
  app.set('query parser', 'simple')
  if (trustProxy) app.set('trust proxy', trustProxy)
  const cookies = sessionCookies(origin)
  const account = await accounts(pool)
  const posts = forum(pool)
  const admin = moderation(pool, posts)
  const read = queries(pool, cursorSecret)
  const writeLimit = rateLimit({ max: 180, windowMs: 60000 })
  const adminLimit = rateLimit({ max: 30, windowMs: 60000 })
  const json = express.json({ limit: '32kb', inflate: false })
  const api = express.Router()

  app.use((req, res, next) => {
    req.requestId = randomUUID()
    res.set({
      'X-Request-Id': req.requestId,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      ...(configured.protocol === 'https:' && { 'Strict-Transport-Security': 'max-age=31536000' }),
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    })
    next()
  })

  app.get('/healthz', async (_req, res) => {
    await pool.query('SELECT id FROM boards LIMIT 1')
    res.set('Cache-Control', 'no-store').json({ status: 'ok' })
  })

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      cookies.verifyCsrf(req)
      writeLimit([req.ip])
      const bodyDeclared = Boolean(req.headers['transfer-encoding']) || Number(req.headers['content-length']) > 0
      if (bodyDeclared && !req.is('application/json')) {
        throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', '请使用 UTF-8 JSON 提交。')
      }
    }
    req.sessionToken = cookies.session(req)
    next()
  })
  api.use(json)

  async function user(req, _res, next) {
    req.user = requireSession(await authenticate(pool, req.sessionToken))
    next()
  }

  api.get('/session', async (req, res) => res.json({
    user: await authenticate(pool, req.sessionToken), csrfToken: cookies.issueCsrf(req, res)
  }))
  api.post('/register', async (req, res) => res.status(201).json(await account.register(req.body, req.ip)))
  api.post('/login', async (req, res) => {
    const result = await account.login(req.body, req.ip, req.sessionToken)
    cookies.writeSession(res, result.session)
    res.json({ user: result.user, csrfToken: cookies.issueCsrf(req, res, true) })
  })
  api.post('/logout', async (req, res) => {
    fields(req.body ?? {})
    await account.logout(req.sessionToken)
    cookies.clearSession(res)
    res.json({ user: null, csrfToken: cookies.issueCsrf(req, res, true) })
  })

  api.get('/boards', async (_req, res) => res.json({ items: await read.boards() }))
  api.get('/posts', async (req, res) => res.json(await read.posts(fields(req.query, ['boardId', 'cursor', 'limit']))))
  api.get('/posts/hot', async (_req, res) => res.json({ items: await read.hot() }))
  api.get('/posts/:id', async (req, res) => res.json(await read.post(id(req.params.id))))
  api.get('/posts/:id/replies', async (req, res) =>
    res.json(await read.replies(id(req.params.id), fields(req.query, ['cursor', 'limit']))))
  api.get('/me/posts', user, async (req, res) =>
    res.json(await read.mine(req.user.id, fields(req.query, ['cursor', 'limit']))))
  api.get('/me/points', user, async (req, res) =>
    res.json(await read.points(req.user.id, fields(req.query, ['cursor', 'limit']))))

  api.post('/posts', async (req, res) => {
    const input = fields(req.body, ['boardId', 'title', 'body', 'anonymous', 'requestKey'])
    const result = await posts.createPost(req.sessionToken, requestKey(input.requestKey), {
      boardId: id(input.boardId), title: text(input.title, 80, '标题'),
      body: text(input.body, 5000, '正文'), anonymous: flag(input.anonymous)
    })
    res.status(result.status).json(result.data)
  })
  api.post('/posts/:id/replies', async (req, res) => {
    const input = fields(req.body, ['body', 'quoteReplyId', 'requestKey'])
    const postId = id(req.params.id)
    const result = await posts.createReply(req.sessionToken, requestKey(input.requestKey), {
      postId, body: text(input.body, 2000, '回复'),
      quoteReplyId: input.quoteReplyId == null ? null : id(input.quoteReplyId)
    })
    res.status(result.status).json({
      ...result.data, cursor: read.replyPosition(postId, result.data.floor)
    })
  })
  for (const [resource, kind] of [['posts', 'POST'], ['replies', 'REPLY']]) {
    api.delete('/' + resource + '/:id', async (req, res) => {
      fields(req.body ?? {})
      res.json(await posts.deleteContent(req.sessionToken, kind, id(req.params.id)))
    })
    api.post('/admin/' + resource + '/:id/delete', user, async (req, res) => {
      requireAdmin(req.user)
      adminLimit([req.user.id])
      const input = fields(req.body, ['reason'])
      res.json(await admin.deleteAsAdmin(req.sessionToken, kind, id(req.params.id), text(input.reason, 200, '原因')))
    })
  }

  api.post('/admin/users/:id/ban', user, async (req, res) => {
    requireAdmin(req.user)
    adminLimit([req.user.id])
    const input = fields(req.body, ['banned', 'reason'])
    res.json(await admin.setBan(req.sessionToken, id(req.params.id), flag(input.banned), text(input.reason, 200, '原因')))
  })
  api.post('/admin/posts/:id/trace', user, async (req, res) => {
    requireAdmin(req.user)
    adminLimit([req.user.id])
    const input = fields(req.body, ['reason'])
    res.json(await admin.traceAuthor(req.sessionToken, id(req.params.id), text(input.reason, 200, '原因')))
  })
  api.get('/admin/users', user, async (req, res) => {
    requireAdmin(req.user)
    res.json(await read.findUser(username(fields(req.query, ['username']).username)))
  })
  api.get('/admin/audits', user, async (req, res) => {
    requireAdmin(req.user)
    res.json(await read.audits(fields(req.query, ['cursor', 'limit'])))
  })

  api.use(() => { throw unavailable() })
  app.use('/api', api)
  app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url)), { dotfiles: 'deny' }))
  app.use(() => { throw unavailable() })
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    let result = error
    if (!(result instanceof HttpError)) {
      if (error.type === 'entity.too.large') {
        result = new HttpError(413, 'BODY_TOO_LARGE', '请求内容过长。')
      } else if (error.type?.startsWith('charset.') || error.type?.startsWith('encoding.')) {
        result = new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', '请使用 UTF-8 JSON 提交。')
      } else if (error.status === 400 || error instanceof URIError) {
        result = new HttpError(400, 'INVALID_INPUT', '请求格式不正确。')
      } else {
        const code = error.code || error.cause?.code || ''
        const temporary = !code || /^(08|53|57P|55P|ECONN|ETIMEDOUT|EPIPE)/.test(code) ||
          ['40001', '40P01', '53300', '57014'].includes(code)
        log.error({ requestId: req.requestId, failure: code || error.name })
        result = temporary && (code || /timeout|connection terminated/i.test(error.message))
          ? new HttpError(503, 'SERVICE_UNAVAILABLE', '服务暂时不可用，请稍后重试。')
          : new HttpError(500, 'INTERNAL_ERROR', '操作暂未完成，请稍后重试。')
      }
    } else if (result.code === 'UNEXPECTED_FIELD') {
      log.warn({ requestId: req.requestId, failure: result.code })
    }
    res.set('Cache-Control', 'no-store').status(result.status)
      .json({ code: result.code, message: result.message, requestId: req.requestId })
  })
  return app
}
