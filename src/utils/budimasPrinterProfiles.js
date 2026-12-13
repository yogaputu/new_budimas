
const STORAGE_KEY = 'budimas:printer-profiles:v1'
const AGENT_URL = 'http://127.0.0.1:18181'

export const DEFAULT_PROFILES = {
  faktur: {
    printer: '',
    mode: 'raw',
    match: 'lx'
  },
  suratJalan: {
    printer: '',
    mode: 'raw',
    match: 'lq'
  },
  laporan: {
    printer: '',
    mode: 'driver',
    match: 'ink'
  }
}

export function loadPrinterProfiles() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || '{}'
    )

    return Object.fromEntries(
      Object.entries(DEFAULT_PROFILES).map(([key, value]) => [
        key,
        { ...value, ...(saved[key] || {}) }
      ])
    )
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_PROFILES))
  }
}

export function savePrinterProfiles(profiles) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(profiles)
  )
}

export function suggestPrinter(printers, match) {
  const patterns = {
    lx: /\bLX[\s-]?\d+/i,
    lq: /\bLQ[\s-]?\d+/i,
    ink: /EPSON.*(L\d{3,}|ECOTANK|INKJET|WF-|XP-|ET-)/i
  }

  return printers.find(name =>
    patterns[match]?.test(name)
  ) || ''
}

export async function agentRequest(path, token, options = {}) {
  const response = await fetch(`${AGENT_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...options.headers
    }
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.error || `Agent HTTP ${response.status}`
    )
  }

  return result
}

export async function getLocalPrinters(token) {
  const result = await agentRequest('/printers', token)
  return result.printers || []
}

export async function testRawPrinter(token, printer) {
  const text =
    '\x1B@' +
    'BUDIMAS - TEST PRINT\r\n' +
    '========================\r\n' +
    'Printer: ESC/P RAW\r\n' +
    'Status : TEST\r\n' +
    '\r\n\r\n'

  const bytes = new TextEncoder().encode(text)
  let binary = ''

  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }

  return agentRequest('/print/raw', token, {
    method: 'POST',
    body: JSON.stringify({
      printer,
      data: btoa(binary),
      copies: 1
    })
  })
}
