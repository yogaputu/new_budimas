
/**
 * Budimas Print Agent
 * Windows / macOS
 *
 * Local API: http://127.0.0.1:18181
 *
 * Mendukung:
 * - Autentikasi token
 * - Deteksi agent
 * - Daftar printer lokal
 * - ESC/P RAW
 * - PDF melalui driver
 * - Test print
 */

const BASE = 'http://127.0.0.1:18181'

const TOKEN_KEY = 'budimas.printAgent.token.session'
const REMEMBER_KEY = 'budimas.printAgent.remember'

const REQUEST_TIMEOUT = 30000

// ============================================
// TOKEN MANAGEMENT
// ============================================

export function getAgentToken() {
  return (
    sessionStorage.getItem(TOKEN_KEY) ||
    localStorage.getItem(TOKEN_KEY) ||
    ''
  )
}

export function hasAgentToken() {
  return Boolean(getAgentToken())
}

export function setAgentToken(value, remember = false) {
  const token = String(value || '').trim()

  if (!token) {
    throw new Error('Token agent tidak boleh kosong.')
  }

  if (remember) {
    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(REMEMBER_KEY, 'true')
    sessionStorage.removeItem(TOKEN_KEY)
  } else {
    sessionStorage.setItem(TOKEN_KEY, token)
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(REMEMBER_KEY)
  }

  return true
}

export function clearAgentToken() {
  sessionStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REMEMBER_KEY)
}

export function isAgentTokenRemembered() {
  return localStorage.getItem(REMEMBER_KEY) === 'true'
}

// ============================================
// HTTP REQUEST
// ============================================

export async function agentRequest(
  path,
  { method = 'GET', body, timeout = REQUEST_TIMEOUT } = {}
) {
  const token = getAgentToken()

  if (!token) {
    throw new Error(
      'Token Budimas Print Agent belum tersedia.'
    )
  }

  const controller = new AbortController()

  const timer = setTimeout(() => {
    controller.abort()
  }, timeout)

  try {
    const response = await fetch(`${BASE}${path}`, {
      method,
      cache: 'no-store',
      signal: controller.signal,

      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined
          ? { 'Content-Type': 'application/json' }
          : {})
      },

      ...(body !== undefined
        ? { body: JSON.stringify(body) }
        : {})
    })

    const result = await response
      .json()
      .catch(() => ({}))

    if (!response.ok) {
      throw new Error(
        result.error ||
        result.message ||
        `Print Agent HTTP ${response.status}`
      )
    }

    return result
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error(
        'Koneksi Budimas Print Agent timeout.'
      )
    }

    if (error instanceof TypeError) {
      throw new Error(
        'Tidak dapat terhubung ke Budimas Print Agent. ' +
        'Pastikan agent berjalan dan izin koneksi browser sudah benar.'
      )
    }

    throw error
  } finally {
    clearTimeout(timer)
  }
}

// ============================================
// AGENT STATUS
// ============================================

export async function checkBudimasAgent() {
  return agentRequest('/health', {
    timeout: 10000
  })
}

export async function listBudimasAgentPrinters() {
  const result = await agentRequest('/printers', {
    timeout: 15000
  })

  if (!Array.isArray(result.printers)) {
    return []
  }

  return result.printers
    .map(item => {
      if (typeof item === 'string') {
        return item.trim()
      }

      if (item && typeof item === 'object') {
        return String(
          item.name ||
          item.printerName ||
          ''
        ).trim()
      }

      return ''
    })
    .filter(Boolean)
}

// ============================================
// BASE64 ENCODING
// ============================================

function base64Bytes(bytes) {
  const data =
    bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes)

  let binary = ''

  const chunkSize = 8192

  for (let i = 0; i < data.length; i += chunkSize) {
    const chunk = data.subarray(
      i,
      i + chunkSize
    )

    binary += String.fromCharCode(...chunk)
  }

  return btoa(binary)
}

// ============================================
// ESC/P RAW PRINT
// ============================================

export async function printRawAgent(
  printer,
  bytes,
  copies = 1
) {
  if (!printer) {
    throw new Error('Printer belum dipilih.')
  }

  const data = base64Bytes(bytes)

  return agentRequest('/print/raw', {
    method: 'POST',

    body: {
      printer,
      data,
      copies: Math.max(
        1,
        Math.min(10, Number(copies) || 1)
      )
    },

    timeout: 60000
  })
}

// ============================================
// PDF DRIVER PRINT
// ============================================

export async function printPdfAgent(
  printer,
  pdfBytes,
  copies = 1
) {
  if (!printer) {
    throw new Error('Printer belum dipilih.')
  }

  const data = base64Bytes(pdfBytes)

  return agentRequest('/print/document', {
    method: 'POST',

    body: {
      printer,
      format: 'pdf',
      data,
      copies: Math.max(
        1,
        Math.min(10, Number(copies) || 1)
      )
    },

    timeout: 60000
  })
}

// ============================================
// GENERATE SIMPLE PDF TEST
// ============================================

function createTestPdf() {
  const text = 'BUDIMAS TEST PRINT - DRIVER'

  const stream =
    `BT /F1 14 Tf 40 150 Td (${text}) Tj ET`

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',

    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',

    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',

    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',

    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  ]

  let pdf = '%PDF-1.4\n'

  const offsets = [0]

  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length)

    pdf +=
      `${i + 1} 0 obj\n` +
      `${objects[i]}\n` +
      'endobj\n'
  }

  const xref = pdf.length

  pdf +=
    `xref\n0 ${objects.length + 1}\n` +
    '0000000000 65535 f \n'

  for (let i = 1; i < offsets.length; i++) {
    pdf +=
      `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }

  pdf +=
    'trailer\n' +
    `<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xref}\n%%EOF`

  return new TextEncoder().encode(pdf)
}

// ============================================
// TEST PRINT
// ============================================

export async function testPrintAgent(
  printer,
  mode = 'raw'
) {
  if (!printer) {
    throw new Error(
      'Silakan pilih printer terlebih dahulu.'
    )
  }

  // ESC/P untuk Epson LX / LQ
  if (mode === 'raw') {
    const content =
      '\x1B@' +
      'BUDIMAS PRINT AGENT\r\n' +
      '========================\r\n' +
      'TEST PRINT ESC/P RAW\r\n' +
      'STATUS : OK\r\n' +
      '========================\r\n' +
      '\r\n\r\n'

    const bytes = Uint8Array.from(
      content,
      char => char.charCodeAt(0)
    )

    return printRawAgent(printer, bytes, 1)
  }

  // PDF untuk HP LaserJet / Epson Inkjet
  if (mode === 'driver') {
    const pdfBytes = createTestPdf()

    return printPdfAgent(
      printer,
      pdfBytes,
      1
    )
  }

  throw new Error(
    `Mode cetak tidak dikenal: ${mode}`
  )
}

export async function printHtmlAgent(printer, html, copies = 1) {
  const health = await checkBudimasAgent()
  if (!health.capabilities?.includes('html')) {
    throw new Error('Agent ini belum mendukung faktur HTML. Pasang Agent Windows terbaru atau pilih QZ Tray.')
  }
  return agentRequest('/print/html', { method: 'POST', body: { printer, html, copies }, timeout: 110000 })
}
