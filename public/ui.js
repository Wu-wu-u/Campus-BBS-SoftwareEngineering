const dialog = document.querySelector('#confirmation')

export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key === 'class') node.className = value
    else node.setAttribute(key, value === true ? '' : String(value))
  }
  for (const child of children.flat(Infinity)) {
    if (child !== null && child !== undefined && child !== false) node.append(child)
  }
  return node
}

export function link(label, route, kind = '') {
  return el('a', { href: '#' + route, class: kind }, label)
}

export function button(label, kind = '', action, type = 'button') {
  return el('button', { type, class: 'button ' + kind, onclick: action }, label)
}

export function field(label, control, hint) {
  if (hint) control.setAttribute('aria-describedby', control.id + '-hint')
  return el('div', { class: 'field' }, el('label', { for: control.id }, label), control,
    hint && el('small', { id: control.id + '-hint', class: 'hint' }, hint))
}

export function feedback() {
  return el('p', { class: 'feedback', role: 'status', 'aria-live': 'polite' })
}

export function message(node, text, error = false) {
  node.classList.toggle('error', error)
  node.textContent = text
}

export function confirmAction(text, label, danger = true) {
  document.querySelector('#confirmation-message').textContent = text
  const submit = document.querySelector('#confirmation-submit')
  submit.textContent = label
  submit.className = 'button ' + (danger ? 'danger' : 'primary')
  dialog.returnValue = 'cancel'
  dialog.showModal()
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true })
  })
}

export function bindForm(form, submit, status, action) {
  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (submit.disabled) return
    submit.disabled = true
    message(status, '')
    try {
      await action()
    } catch (error) {
      message(status, error.message || '操作暂未完成。', true)
    } finally {
      submit.disabled = false
    }
  })
}

const clock = new Intl.DateTimeFormat('zh-CN', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
})

export function date(value) {
  return el('time', { datetime: value, title: new Date(value).toLocaleString('zh-CN') }, clock.format(new Date(value)))
}

export function panel(title, content, aside) {
  return el('section', { class: 'panel' },
    el('header', { class: 'panel-head' }, el('h2', {}, title), aside), content)
}

export const empty = text => el('p', { class: 'empty' }, text)
