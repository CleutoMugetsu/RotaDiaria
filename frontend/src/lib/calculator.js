/**
 * Avaliador aritmético seguro (sem eval() nem new Function()).
 * Suporta +, -, *, /, ×, ÷, parênteses e vírgula/ponto decimal brasileiro.
 */

function normalizeNumberToken(rawToken) {
  const token = String(rawToken || '').trim();
  if (!token) return NaN;

  const hasComma = token.includes(',');
  const hasDot = token.includes('.');

  let normalized = token;
  if (hasComma && hasDot) {
    // Último separador define o decimal (ex.: 1.250,50 -> 1250.50)
    if (token.lastIndexOf(',') > token.lastIndexOf('.')) {
      normalized = token.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = token.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = token.split(',');
    if (parts.length > 2) {
      normalized = token.replace(/,/g, '');
    } else {
      normalized = token.replace(',', '.');
    }
  } else if (hasDot) {
    const parts = token.split('.');
    if (parts.length > 2) {
      normalized = token.replace(/\./g, '');
    }
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

function tokenize(input) {
  const cleaned = String(input || '')
    .replace(/R\$/gi, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/=/g, '')
    .trim();

  if (!cleaned) return null;

  const tokens = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/[0-9.,]/.test(ch)) {
      let rawNum = '';
      while (i < cleaned.length && /[0-9.,]/.test(cleaned[i])) {
        rawNum += cleaned[i];
        i += 1;
      }
      const value = normalizeNumberToken(rawNum);
      if (!Number.isFinite(value)) return null;
      tokens.push({ type: 'number', value });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }

    // Caractere não suportado
    return null;
  }

  return tokens.length > 0 ? tokens : null;
}

/**
 * Retorna true se o texto contiver operador aritmético (+ - * / × ÷) ou parênteses.
 */
export function isMathExpression(raw) {
  const str = String(raw || '').trim();
  if (!str) return false;
  // Ignora apenas um sinal negativo inicial simples (ex.: "-10")
  if (/^-\s*[\d.,]+$/.test(str)) return false;
  return /[+\-*\/×÷()]/.test(str);
}

/**
 * Avalia uma expressão matemática segura usando descida recursiva.
 * Retorna o número arredondado em 2 casas decimais ou null se inválida.
 */
export function evaluateMathExpression(raw) {
  const tokens = tokenize(raw);
  if (!tokens) return null;

  let pos = 0;

  function peek() {
    return tokens[pos] || null;
  }

  function consume() {
    const tok = tokens[pos] || null;
    pos += 1;
    return tok;
  }

  function parseExpression() {
    let left = parseTerm();
    if (left === null) return null;

    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseFactor();
    if (left === null) return null;

    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/') {
        if (right === 0) return null;
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  }

  function parseFactor() {
    const tok = peek();
    if (!tok) return null;

    if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const inner = parseFactor();
      if (inner === null) return null;
      return tok.value === '-' ? -inner : inner;
    }

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const inner = parseExpression();
      if (inner === null) return null;
      if (peek()?.type !== 'paren' || peek()?.value !== ')') return null;
      consume();
      return inner;
    }

    return null;
  }

  const result = parseExpression();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }

  return Math.round(result * 100) / 100;
}

/**
 * Converte qualquer entrada numérica (simples BR/US ou expressão matemática) em number.
 */
export function parseCurrencyInput(raw) {
  if (raw === null || raw === undefined) return NaN;
  const str = String(raw).trim();
  if (!str) return NaN;
  const evaluated = evaluateMathExpression(str);
  return evaluated === null ? NaN : evaluated;
}

export function formatResolvedNumber(num) {
  if (!Number.isFinite(num)) return '';
  return Number(Math.round(num * 100) / 100).toFixed(2);
}
