import { api, refreshSession, session } from './api.js'
import { el, link, button, field, feedback, message, bindForm, confirmAction, panel, date, empty } from './ui.js'

const main = document.querySelector('#main')
const announcements = document.querySelector('#announcements')
const nav = document.querySelector('#navigation')
const account = document.querySelector('#account')
const postPath = id => '/posts/' + id
const label = text => el('span', {}, text)
let generation = 0
let notice = ''
let loginName = ''

function routeWith(path, query = {}) {
  const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value))
  return path + (params.size ? '?' + params : '')
}

function go(path, result = '') {
  notice = result
  if (location.hash === '#' + path) render()
  else location.hash = path
}

function loginLink(target, label = '登录', kind = 'button primary') {
  return link(label, routeWith('/login', { next: target }), kind)
}

function navLink(label, target, current) {
  const anchor = link(label, target, 'nav-link')
  if (current) anchor.setAttribute('aria-current', 'page')
  return anchor
}

function header(path) {
  nav.replaceChildren(navLink('讨论区', '/', path === '/'), navLink('十大热门', '/hot', path === '/hot'))
  account.replaceChildren()
  if (session.user) {
    account.append(navLink('个人中心', '/me', path === '/me'))
    if (session.user.role === 'ADMIN') account.append(navLink('管理', '/admin', path === '/admin'))
  } else {
    account.append(navLink('登录', '/login', path === '/login'), link('注册', '/register', 'button'))
  }
}

function composeLink(boardId) {
  const target = routeWith('/new', { board: boardId })
  return session.user ? link('+ 发布帖子', target, 'button') : loginLink(target, '+ 发布帖子', 'button')
}

function paging(path, params, current, nextCursor, label = '返回第一页') {
  return el('div', { class: 'pager', 'aria-label': '分页' },
    current && link(label, routeWith(path, params), 'button'),
    nextCursor && link('下一页', routeWith(path, { ...params, cursor: nextCursor }), 'button'))
}

function topicList(items, boards, hot = false) {
  if (!items.length) return empty('这里还没有帖子。')
  return el('ul', { class: 'row-list' }, items.map(item => {
    const index = boards.findIndex(board => board.id === item.boardId)
    const name = boards[index]?.name ?? '板块'
    return el('li', { class: 'topic' },
      el('span', { class: 'topic-mark', 'data-tone': index, 'aria-hidden': true }, name[0]),
      el('div', { class: 'topic-info' }, el('h3', {}, link(item.title, postPath(item.id))),
        el('div', { class: 'meta' }, label(name), label(item.displayAuthor), date(item.createdAt))),
      hot && el('span', { class: 'chip' }, item.replyCount + ' 条回复'))
  }))
}

async function home(query) {
  const board = query.get('board')
  const cursor = query.get('cursor')
  const [{ items: boards }, latest, { items: hot }] = await Promise.all([
    api('/boards'), api(routeWith('/posts', { boardId: board, cursor })), api('/posts/hot')
  ])
  const current = boards.find(item => item.id === board)
  const boardsNav = el('nav', { class: 'board-nav stack', 'aria-label': '板块' },
    boardLink('全部板块', '/', !board),
    boards.map(item => boardLink(item.name, routeWith('/', { board: item.id }), item.id === board, item.description)))
  const top = hot.length ? el('ol', { class: 'rank-list' }, hot.slice(0, 5).map((item, index) =>
    el('li', {}, el('span', { class: 'rank-number', 'aria-hidden': true }, index + 1),
      el('div', {}, link(item.title, postPath(item.id), 'rank-link'),
        el('div', { class: 'meta' }, item.replyCount + ' 条回复')))))
    : el('p', { class: 'muted' }, '最近七天暂无帖子。')
  return el('div', {},
    el('section', { class: 'hero' },
      el('div', {}, el('h1', {}, '校园讨论区'), el('p', {}, '聊课程、分享校园生活，也可以匿名发帖。')),
      composeLink(current?.id)),
    el('div', { class: 'columns home-layout' },
      panel(current?.name ?? '最新讨论', el('div', {}, topicList(latest.items, boards),
        paging('/', { board }, cursor, latest.nextCursor)), el('p', {}, '按发布时间排序')),
      el('aside', { class: 'sidebar stack' },
        el('section', { class: 'panel panel-body stack' }, el('h2', {}, '板块'), boardsNav),
        el('section', { class: 'panel panel-body stack hot-panel' },
          el('div', { class: 'section-title' }, el('h2', {}, '十大热门'), link('查看全部', '/hot')),
          top))))
}

function boardLink(name, path, active, description) {
  return el('a', { href: '#' + path, class: 'board-link', 'aria-current': active ? 'page' : null },
    el('strong', {}, name), description && el('small', { class: 'hint' }, description))
}

async function hotPage() {
  const [{ items }, { items: boards }] = await Promise.all([api('/posts/hot'), api('/boards')])
  return el('div', { class: 'stack-lg' }, el('div', { class: 'stack' },
    el('h1', {}, '十大热门'), el('p', { class: 'muted' }, '最近七天发布的帖子，按有效回复数量排序。')),
  el('section', { class: 'panel', 'aria-label': '热门帖子' }, topicList(items, boards, true)))
}

function authPage(register, query) {
  const mode = register ? '注册' : '登录'
  const wanted = query.get('next') || '/'
  const next = /^\/(?!\/)/.test(wanted) ? wanted : '/'
  const name = el('input', { id: 'username', name: 'username', required: true, autocomplete: 'username',
    pattern: '[a-zA-Z0-9_]{3,20}', maxlength: 20, autocapitalize: 'off', value: loginName })
  loginName = ''
  const secret = el('input', { id: 'password', name: 'password', type: 'password', required: true,
    maxlength: 128, autocomplete: register ? 'new-password' : 'current-password' })
  const toggle = button('显示密码', '', () => {
    const show = secret.type === 'password'
    secret.type = show ? 'text' : 'password'
    toggle.textContent = show ? '隐藏密码' : '显示密码'
    toggle.setAttribute('aria-pressed', String(show))
  })
  toggle.setAttribute('aria-pressed', 'false')
  toggle.setAttribute('aria-controls', 'password')
  const status = feedback()
  const submit = button(mode, 'primary', undefined, 'submit')
  const form = el('form', { class: 'stack' },
    field('用户名', name, register && '3–20 位字母、数字或下划线。'),
    field('密码', secret, register && '8–64 个字符，至少含一个字母和一个数字。'),
    el('div', { class: 'actions' }, toggle, submit), status)
  bindForm(form, submit, status, async () => {
    const result = await api(register ? '/register' : '/login', {
      method: 'POST', body: { username: name.value, password: secret.value }
    })
    secret.value = ''
    if (register) {
      loginName = result.username
      go(routeWith('/login', { next }), '注册成功，请登录。')
    } else {
      Object.assign(session, result)
      go(next, '登录成功。')
    }
  })
  return el('section', { class: 'panel panel-body stack auth-card' }, el('h1', {}, mode), form,
    el('p', { class: 'muted' }, register ? '已有账号？ ' : '还没有账号？ ',
      link(register ? '去登录' : '注册账号', routeWith(register ? '/login' : '/register', { next }))))
}

function requireUser(target) {
  return el('section', { class: 'narrow panel panel-body stack' },
    el('h1', {}, '请先登录'), el('div', {}, loginLink(target)))
}

function canPublish() {
  return session.user?.status !== 'BANNED'
}

const draftKey = path => 'bbs-draft:' + session.user.id + ':' + path

function awaitingResult(path) {
  try {
    return Boolean(sessionStorage.getItem(draftKey(path)))
  } catch {
    return false
  }
}

function publishForm(form, submit, status, readInput, restoreInput, path, completed, extraControls = []) {
  const storeKey = draftKey(path)
  const warnings = el('p', { class: 'hint', hidden: true },
    '提交结果未确认。请重试同一次操作，以免重复发布。')
  const controls = [...form.elements].filter(control => control !== submit && control.tagName !== 'BUTTON')
  controls.push(...extraControls)
  const label = submit.textContent
  let pending
  let uncertain = false

  function confirmPending(active) {
    uncertain = active
    controls.forEach(control => { control.disabled = active })
    warnings.hidden = !active
    submit.textContent = active ? '重试提交' : label
  }

  function save(value) {
    pending = value
    try {
      if (value) sessionStorage.setItem(storeKey, JSON.stringify(value))
      else sessionStorage.removeItem(storeKey)
    } catch {}
  }

  try {
    const draft = JSON.parse(sessionStorage.getItem(storeKey))
    if (draft?.requestKey) {
      pending = draft
      restoreInput(draft)
      confirmPending(true)
    }
  } catch {}

  form.append(warnings)
  bindForm(form, submit, status, async () => {
    if (!pending) save({ ...readInput(), requestKey: crypto.randomUUID() })
    controls.forEach(control => { control.disabled = true })
    try {
      const result = await api(path, { method: 'POST', body: pending })
      save(undefined)
      confirmPending(false)
      if (result.status === 'DELETED') {
        message(status, '原操作已完成，但内容目前已删除。')
        return
      }
      completed(result)
    } catch (error) {
      const delayed = error.uncertain || error.code === 'ACCOUNT_CHANGED' || (uncertain && (
        error.status === 401 || error.status === 429 || error.code === 'CSRF'
      ))
      if (delayed) confirmPending(true)
      else {
        save(undefined)
        confirmPending(false)
      }
      if (error.status === 401) {
        session.user = null
        header(location.hash.slice(1).split('?')[0])
      }
      throw error
    }
  })
  return () => Boolean(pending)
}

async function compose(query) {
  if (!session.user) return requireUser(routeWith('/new', { board: query.get('board') }))
  if (!canPublish() && !awaitingResult('/posts')) return el('section', { class: 'panel panel-body narrow stack' },
    el('h1', {}, '发布帖子'), el('p', { class: 'feedback' }, '账号已封禁，暂时无法发布或回复。'))
  const { items: boards } = await api('/boards')
  const board = el('select', { id: 'board', required: true },
    el('option', { value: '' }, '请选择板块'),
    boards.map(item => el('option', { value: item.id, selected: item.id === query.get('board') }, item.name)))
  const title = el('input', { id: 'title', required: true, maxlength: 160 })
  const body = el('textarea', { id: 'body', rows: 8, required: true, maxlength: 10000 })
  const anonymous = el('input', { id: 'anonymous', type: 'checkbox', 'aria-describedby': 'anonymous-hint' })
  const status = feedback()
  const submit = button('发布帖子', 'primary', undefined, 'submit')
  const form = el('form', { class: 'stack' }, field('板块', board),
    field('标题', title, '最多 80 个字符。'), field('正文', body, '纯文本，最多 5000 个字符。'),
    el('div', {}, el('label', { class: 'inline-choice' }, anonymous, '匿名发布'),
      el('p', { id: 'anonymous-hint', class: 'hint' }, '公开页面隐藏此帖作者。授权管理员可在记录审计后追溯，后续回复仍显示用户名。')),
    el('div', { class: 'actions' }, submit, link('取消', '/', 'button')), status)
  publishForm(form, submit, status, () => ({
    boardId: board.value, title: title.value, body: body.value, anonymous: anonymous.checked
  }), draft => {
    board.value = draft.boardId
    title.value = draft.title
    body.value = draft.body
    anonymous.checked = draft.anonymous
  }, '/posts', result => go(postPath(result.id), '帖子已发布，获得 2 积分。'))
  return el('section', { class: 'panel panel-body narrow stack' }, el('h1', {}, '发布帖子'), form)
}

function deleteButton(path, name, trigger, status, action) {
  return button('删除', 'danger', async event => {
    const control = event.currentTarget
    if (!await confirmAction(trigger, '删除' + name)) return
    control.disabled = true
    try {
      await api(path, { method: 'DELETE' })
      action()
    } catch (error) {
      message(status, error.message, true)
    } finally {
      control.disabled = false
    }
  })
}

function replyForm(post) {
  let quote
  const body = el('textarea', { id: 'reply-body', rows: 4, required: true, maxlength: 4000 })
  const quoteText = el('span', { class: 'meta' })
  const clear = button('移除引用', '', () => {
    quote = undefined
    quoteBox.hidden = true
    body.focus()
  })
  const quoteBox = el('div', { class: 'quote', hidden: true }, quoteText, el('div', {}, clear))
  const status = feedback()
  const submit = button('发表回复', 'primary', undefined, 'submit')
  const form = el('form', { class: 'stack' }, quoteBox,
    field('回复内容', body, '纯文本，最多 2000 个字符。'), el('div', {}, submit), status)
  const busy = publishForm(form, submit, status, () => ({
    body: body.value, quoteReplyId: quote?.id || null
  }), draft => {
    body.value = draft.body
    if (draft.quoteReplyId) {
      quote = { id: draft.quoteReplyId }
      quoteText.textContent = '已选引用'
      quoteBox.hidden = false
    }
  }, postPath(post.id) + '/replies', result => {
    go(routeWith(postPath(post.id), { cursor: result.cursor, focus: result.id }), '回复已发表，获得 1 积分。')
  }, [clear])
  return {
    content: panel('发表回复', el('div', { class: 'panel-body' }, form)),
    select(reply) {
      if (busy()) {
        body.scrollIntoView({ block: 'center' })
        return
      }
      quote = reply
      quoteText.textContent = '引用 #' + reply.floor + ' · ' + reply.displayAuthor
      quoteBox.hidden = false
      body.focus()
    }
  }
}

async function detail(postId, query) {
  const cursor = query.get('cursor')
  const path = postPath(postId)
  const [post, replies, { items: boards }] = await Promise.all([
    api(path), api(routeWith(path + '/replies', { cursor })), api('/boards')
  ])
  const current = boards.find(board => board.id === post.boardId)
  const isAdmin = session.user?.role === 'ADMIN'
  const editor = session.user && (canPublish() || awaitingResult(path + '/replies'))
    ? replyForm(post) : null
  const status = feedback()
  const items = replies.items.map(reply => el('li', { class: 'reply', id: 'reply-' + reply.id, tabindex: '-1' },
    el('div', { class: 'meta' }, el('strong', {}, '#' + reply.floor), label(reply.displayAuthor), date(reply.createdAt)),
    reply.quote && el('blockquote', { class: 'quote' }, reply.quote.status === 'DELETED'
      ? el('p', { class: 'muted' }, '引用的回复已删除。')
      : [el('p', { class: 'meta' }, '引用 #' + reply.quote.floor + ' · ' + reply.quote.displayAuthor),
        el('p', { class: 'prose' }, reply.quote.body)]),
    el('p', { class: 'prose' }, reply.body),
    el('div', { class: 'actions' },
      editor && button('引用回复', '', () => editor.select(reply)),
      session.user?.username === reply.displayAuthor &&
        deleteButton('/replies/' + reply.id, '回复', '删除后回复不再公开，原奖励将冲销 1 积分。',
          status, () => go(path, '回复已删除。')),
      isAdmin && link('管理回复', routeWith('/admin', { action: 'delete-reply', id: reply.id }), 'button'))))
  const discussion = panel('讨论回复', el('div', {}, status,
    items.length ? el('ol', { class: 'row-list' }, items) : empty('暂时没有更多回复。'),
    paging(path, {}, cursor, replies.nextCursor, '回复首页')))
  return el('div', { class: 'narrow stack' },
    el('nav', { class: 'meta', 'aria-label': '板块路径' },
      link('讨论区', '/'), current && link(current.name, routeWith('/', { board: current.id }))),
    el('article', { class: 'panel panel-body stack' },
      el('h1', {}, post.title),
      el('div', { class: 'meta' }, label(post.displayAuthor), date(post.createdAt),
        post.anonymous && el('span', { class: 'chip' }, '匿名帖')),
      el('p', { class: 'prose post-body' }, post.body),
      isAdmin && el('div', { class: 'actions' },
        link('管理帖子', routeWith('/admin', { action: 'delete-post', id: postId }), 'button'),
        post.anonymous && link('追溯匿名作者', routeWith('/admin', { action: 'trace', id: postId }), 'button'))),
    discussion, editor?.content ?? el('section', { class: 'panel panel-body' },
      session.user ? '账号已封禁，暂时无法发布或回复。' : loginLink(path, '登录后回复')))
}

async function personal(query) {
  if (!session.user) return requireUser('/me')
  const tab = query.get('tab') === 'points' ? 'points' : 'posts'
  const cursor = query.get('cursor')
  const points = tab === 'points'
  const response = await api(routeWith('/me/' + tab, { cursor }))
  const status = feedback()
  const rows = points ? response.entries : response.items
  const list = rows.length ? el('ul', { class: 'row-list' }, rows.map(row => {
    if (points) {
      return el('li', { class: 'record' },
        el('div', {}, el('strong', {}, (row.source === 'POST' ? '发帖' : '回复') +
          (row.reversal ? '奖励冲销' : '奖励')), el('div', { class: 'meta' }, date(row.createdAt))),
        el('span', { class: row.delta < 0 ? 'delta negative' : 'delta' }, row.delta > 0 ? '+' + row.delta : row.delta))
    }
    return el('li', { class: 'record' },
      el('div', {}, row.status === 'DELETED' ? el('strong', {}, row.title) : link(row.title, postPath(row.id)),
        el('div', { class: 'meta' }, date(row.createdAt), row.anonymous && label('匿名帖'),
          row.status === 'DELETED' && label('已删除'))),
      row.status === 'ACTIVE' && deleteButton('/posts/' + row.id, '帖子',
        '删除后帖子与全部回复不再公开，此帖原奖励将冲销 2 积分。', status,
        () => go(routeWith('/me', { tab: 'posts', cursor }), '帖子已删除。')))
  })) : empty(points ? '还没有积分流水。' : '你还没有发布过帖子。')
  const logoutStatus = feedback()
  const logout = button('退出登录', '', async event => {
    const control = event.currentTarget
    control.disabled = true
    try {
      Object.assign(session, await api('/logout', { method: 'POST' }))
      try {
        for (const key of Object.keys(sessionStorage)) {
          if (key.startsWith('bbs-draft:')) sessionStorage.removeItem(key)
        }
      } catch {}
      go('/', '已退出登录。')
    } catch (error) {
      message(logoutStatus, error.message, true)
    } finally {
      control.disabled = false
    }
  })
  return el('div', { class: 'narrow stack-lg' },
    el('div', { class: 'section-title' }, el('div', { class: 'stack' }, el('h1', {}, '个人中心'),
      el('p', { class: 'meta' }, label(session.user.username), !canPublish() && label('账号已封禁，仍可浏览和删除本人内容。'))),
    logout),
    logoutStatus,
    el('nav', { class: 'actions', 'aria-label': '个人中心' },
      navLink('我的帖子', '/me', !points), navLink('我的积分', '/me?tab=points', points)),
    panel(points ? '积分流水' : '我的帖子', el('div', {}, status,
      points && el('div', { class: 'panel-body' }, el('p', { class: 'muted' }, '当前积分'),
        el('p', { class: 'balance' }, response.balance)), list,
      paging('/me', { tab }, cursor, response.nextCursor))))
}

const adminActions = {
  ban: { label: '封禁账号', target: '账号', api: id => '/admin/users/' + id + '/ban', banned: true },
  unban: { label: '解禁账号', target: '账号', api: id => '/admin/users/' + id + '/ban', banned: false },
  'delete-post': { label: '删除帖子', target: '帖子', api: id => '/admin/posts/' + id + '/delete' },
  'delete-reply': { label: '删除回复', target: '回复', api: id => '/admin/replies/' + id + '/delete' },
  trace: { label: '追溯匿名作者', target: '帖子', api: id => '/admin/posts/' + id + '/trace' }
}
const auditLabels = {
  BAN: '封禁账号', UNBAN: '解禁账号', DELETE_POST: '删除帖子',
  DELETE_REPLY: '删除回复', TRACE_AUTHOR: '追溯匿名作者'
}

async function adminPage(query) {
  if (!session.user) return requireUser('/admin')
  if (session.user.role !== 'ADMIN') throw new Error('仅管理员可访问管理工作台。')
  const cursor = query.get('cursor')
  const initial = Object.hasOwn(adminActions, query.get('action')) ? query.get('action') : 'ban'
  const select = el('select', { id: 'admin-action' }, Object.entries(adminActions).map(([key, rule]) =>
    el('option', { value: key, selected: initial === key }, rule.label)))
  const target = el('input', { id: 'target-id', inputmode: 'numeric', pattern: '[1-9][0-9]{0,18}', required: true,
    value: /^[1-9][0-9]{0,18}$/.test(query.get('id') || '') ? query.get('id') : '' })
  const reason = el('textarea', { id: 'reason', rows: 3, required: true, maxlength: 400 })
  const lookupName = el('input', { id: 'lookup', required: true, pattern: '[a-zA-Z0-9_]{3,20}', maxlength: 20 })
  const targetLabel = el('span')
  const status = feedback()
  const lookupStatus = feedback()
  const submit = button('继续', 'primary', undefined, 'submit')
  const lookupButton = button('查询账号', '', undefined, 'submit')
  const lookup = el('form', { class: 'stack' }, field('按用户名查找账号编号', lookupName),
    el('div', {}, lookupButton), lookupStatus)
  bindForm(lookup, lookupButton, lookupStatus, async () => {
    const user = await api(routeWith('/admin/users', { username: lookupName.value }))
    target.value = user.id
    message(lookupStatus, user.username + ' · 编号 ' + user.id + ' · ' +
      (user.role === 'ADMIN' ? '管理员' : user.status === 'BANNED' ? '已封禁' : '正常'))
  })
  function controls() {
    const action = adminActions[select.value]
    targetLabel.textContent = action.target + '编号'
    lookup.hidden = action.target !== '账号'
    message(status, '')
    message(lookupStatus, '')
  }
  select.addEventListener('change', () => {
    target.value = ''
    controls()
  })
  controls()
  const form = el('form', { class: 'stack' }, field('管理操作', select), field(targetLabel, target),
    field('操作原因', reason, '必填，最多 200 个字符。状态变化及追溯操作会写入审计。'),
    el('div', {}, submit), status)
  const logs = el('div', {}, empty('正在加载审计记录…'))
  async function loadAudits() {
    try {
      const audits = await api(routeWith('/admin/audits', { cursor }))
      const rows = audits.items.length ? el('ul', { class: 'row-list' }, audits.items.map(row => el('li', { class: 'record' },
        el('div', {}, el('strong', {}, auditLabels[row.action] + ' #' + row.targetId),
          el('p', { class: 'prose' }, row.reason), el('div', { class: 'meta' }, label(row.actor), date(row.createdAt))))))
        : empty('暂无审计记录。')
      logs.replaceChildren(rows, paging('/admin', { action: select.value }, cursor, audits.nextCursor))
    } catch (error) {
      logs.replaceChildren(el('div', { class: 'panel-body stack' }, el('p', {}, error.message),
        el('div', { class: 'actions' }, button('重试', '', loadAudits),
          cursor && link('返回第一页', '/admin', 'button'))))
    }
  }
  bindForm(form, submit, status, async () => {
    const operation = select.value
    const action = adminActions[operation]
    const id = target.value
    const explanation = reason.value.trim()
    if (!explanation || [...explanation].length > 200) throw new Error('操作原因须为 1–200 个字符。')
    const consequence = operation.startsWith('delete') ? '内容将从公开页面隐藏，目标内容的原奖励将冲销。'
      : operation === 'trace' ? '系统将在审计提交后显示作者。' : ''
    if (!await confirmAction(action.label + '（' + action.target + ' #' + id + '）？' + consequence,
      action.label, operation !== 'trace' && operation !== 'unban')) return
    const inputs = [select, target, reason, lookupName, lookupButton]
    inputs.forEach(input => { input.disabled = true })
    try {
      const result = await api(action.api(id), { method: 'POST', body: {
        reason: explanation, ...(action.banned !== undefined && { banned: action.banned })
      } })
      reason.value = ''
      message(status, operation === 'trace'
        ? '作者：' + result.username + '（账号编号 ' + result.id + '）'
        : '已完成' + action.label + '。')
      await loadAudits()
    } finally {
      inputs.forEach(input => { input.disabled = false })
    }
  })
  await loadAudits()
  return el('div', { class: 'stack-lg' }, el('h1', {}, '管理工作台'),
    el('div', { class: 'columns' },
      panel('管理操作', el('div', { class: 'panel-body stack' }, lookup, form)), panel('审计记录', logs)))
}

async function render() {
  const current = ++generation
  const [path, rawQuery] = (location.hash.slice(1) || '/').split('?', 2)
  const query = new URLSearchParams(rawQuery)
  const reply = /^\/posts\/([1-9][0-9]{0,18})$/.exec(path)
  header(path)
  main.setAttribute('aria-busy', 'true')
  main.replaceChildren(el('p', { class: 'muted', role: 'status' }, '正在加载…'))
  try {
    let view
    if (reply) view = await detail(reply[1], query)
    else if (path === '/') view = await home(query)
    else if (path === '/hot') view = await hotPage()
    else if (path === '/login' || path === '/register') view = authPage(path === '/register', query)
    else if (path === '/new') view = await compose(query)
    else if (path === '/me') view = await personal(query)
    else if (path === '/admin') view = await adminPage(query)
    else throw new Error('页面不存在。')
    if (current !== generation) return
    main.replaceChildren(view)
    const title = view.querySelector('h1')?.textContent
    document.title = title ? title + ' · 校园 BBS' : '校园 BBS'
    if (notice) {
      announcements.textContent = notice
      main.prepend(el('p', { class: 'feedback page-notice' }, notice))
      notice = ''
    }
    const selected = query.get('focus') && document.getElementById('reply-' + query.get('focus'))
    if (selected) selected.focus()
    else {
      window.scrollTo(0, 0)
      main.focus({ preventScroll: true })
    }
  } catch (error) {
    if (current !== generation) return
    if (error.status === 401) {
      session.user = null
      header(path)
    }
    main.replaceChildren(el('section', { class: 'narrow panel panel-body stack', role: 'status' },
      el('h1', {}, error.status === 404 ? '内容不可用' : '页面暂不可用'),
      el('p', {}, error.message),
      el('div', { class: 'actions' },
        error.status === 401 ? loginLink(path) : error.status !== 404 && button('重试', '', render),
        query.has('cursor') && link('返回第一页', routeWith(path, {
          board: query.get('board'), tab: query.get('tab')
        }), 'button'), link('返回讨论区', '/', 'button'))))
    main.focus({ preventScroll: true })
  } finally {
    if (current === generation) main.removeAttribute('aria-busy')
  }
}

document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault()
  main.focus()
})
window.addEventListener('hashchange', render)
window.addEventListener('bbs:session-changed', render)
try {
  await refreshSession()
} catch {
  announcements.textContent = '暂时无法读取登录状态。'
}
await render()
