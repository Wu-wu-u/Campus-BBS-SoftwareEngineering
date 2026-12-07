export class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function invalid(message = '请求参数不正确。') {
  throw new HttpError(400, 'INVALID_INPUT', message)
}

export function fields(input, allowed = []) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('请提交 JSON 对象。')
  if (Object.keys(input).some(key => !allowed.includes(key))) {
    throw new HttpError(400, 'UNEXPECTED_FIELD', '请求包含未允许的字段。')
  }
  return input
}

export function text(value, max, label) {
  if (typeof value !== 'string') invalid(`请填写${label}。`)
  const clean = value.replace(/\r\n?/g, '\n').trim()
  if (!clean || [...clean].length > max || clean.includes('\0') || !clean.isWellFormed()) {
    invalid(`${label}须为 1–${max} 个字符。`)
  }
  return clean
}

export function id(value) {
  const string = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value
  if (typeof string !== 'string' || !/^[1-9][0-9]{0,18}$/.test(string) ||
      BigInt(string) > 9223372036854775807n) invalid('编号格式不正确。')
  return string
}

export function flag(value) {
  if (typeof value !== 'boolean') invalid('请选择有效的选项。')
  return value
}

export function requestKey(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
    invalid('操作标识格式不正确。')
  }
  return value.toLowerCase()
}

export function username(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!/^[a-z0-9_]{3,20}$/i.test(name)) invalid('用户名须为 3–20 位字母、数字或下划线。')
  return name
}

export function password(value) {
  if (typeof value !== 'string' || !value.isWellFormed() || value.includes('\0') ||
      [...value].length < 8 || [...value].length > 64 || !/[a-z]/i.test(value) || !/[0-9]/.test(value)) {
    invalid('密码须为 8–64 个字符，并含字母和数字。')
  }
  return value
}
