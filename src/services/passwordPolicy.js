// Keep these requirements aligned with RUXAILAB's password policy.
function containsEmailPart(password, email) {
  const localPart = String(email || '').split('@')[0].toLowerCase()
  if (!localPart) return false
  const passwordLower = password.toLowerCase()
  const normalized = localPart.replace(/[^a-z0-9]/g, '')
  const candidates = (localPart.match(/[a-z0-9]+/g) || []).filter((part) => part.length >= 3)
  const words = passwordLower.match(/[a-z]{3,}/g) || []
  if (normalized.length >= 4) candidates.push(normalized)
  return words.some((word) => normalized.includes(word)) ||
    candidates.some((part) => passwordLower.includes(part))
}

function hasRepeatedDigits(digits) {
  for (let length = 1; length <= Math.floor(digits.length / 2); length++) {
    for (let start = 0; start + length * 2 <= digits.length; start++) {
      const pattern = digits.slice(start, start + length)
      if (digits.slice(start + length).startsWith(pattern)) return true
    }
  }
  return false
}

function hasSequentialDigits(digits) {
  let runLength = 1
  let direction = 0
  for (let index = 1; index < digits.length; index++) {
    const difference = Number(digits[index]) - Number(digits[index - 1])
    const nextDirection = difference === 1 || difference === -1 ? difference : 0
    if (nextDirection !== 0 && nextDirection === direction) {
      runLength++
    } else {
      runLength = nextDirection === 0 ? 1 : 2
      direction = nextDirection
    }
    if (runLength >= 3) return true
  }
  return false
}

export function getPasswordRequirements(password = '', email = '') {
  const value = typeof password === 'string' ? password : ''
  const predictable = (value.match(/\d+/g) || []).some((digits) =>
    hasRepeatedDigits(digits) || hasSequentialDigits(digits))
  return [
    { key: 'length', label: 'At least 8 characters', met: value.length >= 8 },
    { key: 'number', label: 'Contains a number', met: /\d/.test(value) },
    { key: 'uppercase', label: 'Contains an uppercase letter', met: /[A-Z]/.test(value) },
    { key: 'symbol', label: 'Contains a symbol', met: /[!@#$%^&*(),.?":{}|<>]/.test(value) },
    { key: 'email', label: 'Does not contain a word from your email', met: !containsEmailPart(value, email) },
    { key: 'pattern', label: 'Avoids repeated or sequential numbers, such as 111 or 123', met: !predictable },
  ]
}
