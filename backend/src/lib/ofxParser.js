const crypto = require('crypto');

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function cleanText(raw) {
  return decodeXmlEntities(raw).replace(/\s+/g, ' ').trim();
}

function decodeOfxBuffer(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    return String(buffer || '');
  }

  // Peek header as latin1 (safe 1-byte mapping) to inspect CHARSET / ENCODING tags
  const headerSlice = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('latin1');
  const charsetMatch = headerSlice.match(/CHARSET\s*:\s*([^\s\r\n]+)/i);
  const encodingMatch = headerSlice.match(/ENCODING\s*:\s*([^\s\r\n]+)/i);
  const declaredCharset = (charsetMatch?.[1] || '').toUpperCase();
  const declaredEncoding = (encodingMatch?.[1] || '').toUpperCase();

  const wantsLatin1 =
    declaredCharset === '1252' ||
    declaredCharset === 'ISO-8859-1' ||
    declaredCharset === 'LATIN1' ||
    declaredEncoding === 'USASCII' ||
    /encoding=["']?(?:iso-8859-1|windows-1252|latin1)/i.test(headerSlice);

  if (wantsLatin1) {
    return buffer.toString('latin1');
  }

  const utf8Text = buffer.toString('utf8');
  // Fallback automatically if invalid UTF-8 sequences produced replacement characters
  if (utf8Text.includes('\uFFFD')) {
    return buffer.toString('latin1');
  }
  return utf8Text;
}

function getField(block, tag) {
  const match = block.match(new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i'));
  return match?.[1] ? match[1].trim() : null;
}

function parseOfxDate(raw) {
  const match = String(raw || '').match(/^(\d{4})(\d{2})(\d{2})/);
  if (!match) {
    throw new Error(`Data OFX inválida: ${raw}`);
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function parseOfxAmount(raw) {
  const cleaned = String(raw || '0')
    .trim()
    .replace(/\s+/g, '');
  // Handle Brazilian decimal comma safely when no dot is present
  const normalized =
    cleaned.includes(',') && !cleaned.includes('.')
      ? cleaned.replace(',', '.')
      : cleaned.replace(/,/g, '');
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Valor OFX inválido: ${raw}`);
  }
  return parsed;
}

function buildFallbackExternalId({ date, signedAmount, type, description }) {
  const hash = crypto
    .createHash('sha256')
    .update(`${date}|${signedAmount.toFixed(2)}|${type}|${description.toLowerCase()}`)
    .digest('hex')
    .slice(0, 20);
  return `ofx:${hash}`;
}

/**
 * Faz o parse de um extrato OFX (SGML ou XML) em JavaScript puro.
 * Portado e adaptado de _referencia_financeiro/src/shared/lib/import/ofx-parser.ts.
 */
function parseOfxContent(input) {
  const rawText = Buffer.isBuffer(input) ? decodeOfxBuffer(input) : String(input || '');
  if (!rawText.trim()) {
    throw new Error('O conteúdo do arquivo OFX está vazio.');
  }

  const ofxIndex = rawText.search(/<OFX>/i);
  const body = ofxIndex >= 0 ? rawText.slice(ofxIndex) : rawText;

  if (!/<OFX>/i.test(body) && !/<STMTTRN>/i.test(body)) {
    throw new Error('Arquivo inválido: não parece ser um extrato OFX válido.');
  }

  const isCreditCard = /<CREDITCARDMSGSRSV1>/i.test(body) || /<CCSTMTRS>/i.test(body);
  const source_type = isCreditCard ? 'credit_card' : 'account';

  const bankRaw = getField(body, 'ORG');
  const bank_name = bankRaw ? cleanText(bankRaw) : 'Desconhecido';
  const accountRaw = getField(body, 'ACCTID');
  const account_number = accountRaw ? cleanText(accountRaw) : null;

  const dtStart = getField(body, 'DTSTART');
  const dtEnd = getField(body, 'DTEND');
  let period = null;
  if (dtStart && dtEnd) {
    try {
      period = { from: parseOfxDate(dtStart), to: parseOfxDate(dtEnd) };
    } catch {
      period = null;
    }
  }

  const blocks = body.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) || [];
  const occurrenceCounts = new Map();
  const items = [];

  for (const block of blocks) {
    const trnType = (getField(block, 'TRNTYPE') || 'DEBIT').toUpperCase();
    const dtPosted = getField(block, 'DTPOSTED');
    if (!dtPosted) continue;

    const rawAmount = parseOfxAmount(getField(block, 'TRNAMT') || '0');
    const amount = Math.round(Math.abs(rawAmount) * 100) / 100;
    const type =
      rawAmount > 0 || (rawAmount === 0 && trnType === 'CREDIT')
        ? 'income'
        : 'expense';

    const memo = getField(block, 'MEMO');
    const name = getField(block, 'NAME');
    const description = cleanText(memo || name || 'Lançamento OFX') || 'Lançamento OFX';
    const date = parseOfxDate(dtPosted);
    const fitIdRaw = getField(block, 'FITID');
    const baseExternalId = fitIdRaw
      ? cleanText(fitIdRaw)
      : buildFallbackExternalId({ date, signedAmount: rawAmount, type, description });

    const occurrenceKey = JSON.stringify([
      baseExternalId,
      date,
      rawAmount.toFixed(2),
      type,
      description.toLowerCase(),
    ]);
    const occurrence = occurrenceCounts.get(occurrenceKey) || 0;
    occurrenceCounts.set(occurrenceKey, occurrence + 1);

    // First occurrence keeps clean FITID; subsequent identical occurrences receive deterministic suffix
    const external_id = occurrence === 0 ? baseExternalId : `${baseExternalId}#${occurrence}`;

    items.push({
      external_id,
      date,
      description,
      amount,
      type,
    });
  }

  return {
    source_type,
    bank_name,
    account_number,
    period,
    items,
  };
}

module.exports = {
  decodeOfxBuffer,
  parseOfxContent,
};
