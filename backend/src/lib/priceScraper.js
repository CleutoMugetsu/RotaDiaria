const PLAYWRIGHT_TIMEOUT_MS = 6000;
const PLAYWRIGHT_MAX_URLS = 3;
const BLOCKED_RESOURCE_TYPES = new Set(['image', 'stylesheet', 'font', 'media']);

const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

function parsePriceText(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? round2(raw) : null;
  }
  if (typeof raw !== 'string') return null;

  const cleaned = raw.replace(/R\$/gi, '').replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const afterComma = cleaned.slice(lastComma + 1);
    if (/^\d{1,2}$/.test(afterComma)) {
      normalized = cleaned.replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastDot !== -1) {
    if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const val = Number.parseFloat(normalized);
  return Number.isFinite(val) && val > 0 ? round2(val) : null;
}

function isBlockedPageTitle(title) {
  const lower = String(title || '').toLowerCase();
  if (!lower) return false;
  return (
    lower.includes('não é possível acessar') ||
    lower.includes('access denied') ||
    lower.includes('attention required') ||
    lower.includes('just a moment') ||
    lower.includes('robô') ||
    lower.includes('robot check') ||
    lower.includes('captcha') ||
    lower.includes('403 forbidden') ||
    lower.includes('error 403')
  );
}

function hasProductSchemaType(node) {
  const t = node?.['@type'];
  if (typeof t === 'string') return t.toLowerCase().includes('product');
  if (Array.isArray(t)) {
    return t.some((entry) => typeof entry === 'string' && entry.toLowerCase().includes('product'));
  }
  return false;
}

function extractOfferPriceFromNode(offers) {
  const list = Array.isArray(offers) ? offers : offers ? [offers] : [];
  for (const offer of list) {
    if (!offer || typeof offer !== 'object') continue;
    const direct = parsePriceText(offer.price);
    if (direct) return direct;
    const low = parsePriceText(offer.lowPrice);
    if (low) return low;
    const specs = Array.isArray(offer.priceSpecification)
      ? offer.priceSpecification
      : offer.priceSpecification
        ? [offer.priceSpecification]
        : [];
    for (const spec of specs) {
      const specPrice = parsePriceText(spec?.price);
      if (specPrice) return specPrice;
    }
  }
  return null;
}

function findProductPriceInJsonLd(data) {
  if (!data) return null;
  if (Array.isArray(data)) {
    for (const entry of data) {
      const found = findProductPriceInJsonLd(entry);
      if (found) return found;
    }
    return null;
  }
  if (typeof data !== 'object') return null;

  if (hasProductSchemaType(data) && data.offers) {
    const offerPrice = extractOfferPriceFromNode(data.offers);
    if (offerPrice) return offerPrice;
  }

  if (Array.isArray(data['@graph'])) {
    const graphFound = findProductPriceInJsonLd(data['@graph']);
    if (graphFound) return graphFound;
  }

  return null;
}

function extractPriceFromJsonLdBlocks(blocks = []) {
  if (!Array.isArray(blocks)) return null;
  for (const raw of blocks) {
    const text = String(raw || '').trim();
    if (!text) continue;
    try {
      const parsed = JSON.parse(text);
      const price = findProductPriceInJsonLd(parsed);
      if (price) return price;
    } catch {
      // Ignore malformed JSON-LD block
    }
  }
  return null;
}

function joinFractionAndCents(fraction, cents) {
  const cleanFraction = String(fraction || '').replace(/[^\d.,]/g, '').replace(/[.,]$/, '').trim();
  if (!cleanFraction) return null;
  const cleanCents = String(cents || '').replace(/[^\d]/g, '').trim();
  if (cleanCents) {
    return parsePriceText(`${cleanFraction},${cleanCents.slice(0, 2)}`);
  }
  return parsePriceText(cleanFraction);
}

function extractPriceFromDomData(url, domData = {}) {
  if (!domData || typeof domData !== 'object') return null;

  let hostname = '';
  try {
    hostname = new URL(String(url || '')).hostname.toLowerCase();
  } catch {
    hostname = '';
  }

  // 1. Mercado Livre specific selectors
  if (hostname.includes('mercadolivre.com.br') || hostname.includes('mercadolibre.com')) {
    const mlPrice = joinFractionAndCents(domData.mlFraction, domData.mlCents);
    if (mlPrice) return mlPrice;
    const mlMeta = parsePriceText(domData.metaItempropPrice);
    if (mlMeta) return mlMeta;
  }

  // 2. Amazon specific selectors
  if (hostname.includes('amazon.')) {
    const offscreen = parsePriceText(domData.amazonOffscreen);
    if (offscreen) return offscreen;
    const wholeAndFrac = joinFractionAndCents(domData.amazonWhole, domData.amazonFraction);
    if (wholeAndFrac) return wholeAndFrac;
    const legacy = parsePriceText(domData.amazonPriceblock);
    if (legacy) return legacy;
  }

  // 3. Generic JSON-LD (@type: "Product" -> offers.price / offers.lowPrice)
  const jsonLdPrice = extractPriceFromJsonLdBlocks(domData.jsonLdBlocks);
  if (jsonLdPrice) return jsonLdPrice;

  // 4. Generic meta tags (og:price:amount, product:price:amount, itemprop="price")
  const metaCandidates = [
    domData.metaProductPrice,
    domData.metaOgPrice,
    domData.metaItempropPrice,
  ];
  for (const candidate of metaCandidates) {
    const parsed = parsePriceText(candidate);
    if (parsed) return parsed;
  }

  return null;
}

function loadDefaultChromium() {
  try {
    // Lazy require so environments without Playwright can still run the server
    const pw = require('playwright');
    return pw?.chromium || null;
  } catch {
    return null;
  }
}

async function scrapePricesWithPlaywright(urls = [], options = {}) {
  const results = new Map();
  if (!Array.isArray(urls) || urls.length === 0) return results;

  const maxUrls =
    Number.isFinite(Number(options?.maxUrls)) && Number(options.maxUrls) >= 0
      ? Number(options.maxUrls)
      : PLAYWRIGHT_MAX_URLS;
  const timeoutMs =
    Number.isFinite(Number(options?.timeoutMs)) && Number(options.timeoutMs) > 0
      ? Number(options.timeoutMs)
      : PLAYWRIGHT_TIMEOUT_MS;

  const uniqueUrls = Array.from(
    new Set(
      urls
        .map((u) => String(u || '').trim())
        .filter((u) => u && /^https?:\/\//i.test(u))
    )
  ).slice(0, maxUrls);

  if (uniqueUrls.length === 0) return results;

  const chromium = options?.chromium !== undefined ? options.chromium : loadDefaultChromium();
  if (!chromium || typeof chromium.launch !== 'function') {
    console.warn('[PriceScraper] Playwright/Chromium indisponível neste ambiente.');
    return results;
  }

  let browser = null;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    const context = await browser.newContext({
      userAgent: DESKTOP_USER_AGENT,
      locale: 'pt-BR',
      extraHTTPHeaders: {
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    await Promise.allSettled(
      uniqueUrls.map(async (targetUrl) => {
        let page = null;
        try {
          page = await context.newPage();
          page.setDefaultTimeout(timeoutMs);

          await page.route('**/*', (route) => {
            const type =
              typeof route?.request === 'function' ? route.request().resourceType() : '';
            if (BLOCKED_RESOURCE_TYPES.has(type)) {
              return route.abort();
            }
            return route.continue();
          });

          await page.goto(targetUrl, {
            waitUntil: 'domcontentloaded',
            timeout: timeoutMs,
          });

          const title = typeof page.title === 'function' ? await page.title() : '';
          if (isBlockedPageTitle(title)) {
            return;
          }

          const domData = await page.evaluate(() => {
            const getText = (selector) => {
              const el = document.querySelector(selector);
              return el ? (el.textContent || '').trim() : '';
            };
            const getAttr = (selector, attr) => {
              const el = document.querySelector(selector);
              return el ? (el.getAttribute(attr) || '').trim() : '';
            };

            const jsonLdBlocks = Array.from(
              document.querySelectorAll('script[type="application/ld+json"]')
            ).map((el) => el.textContent || '');

            return {
              mlFraction: getText('.ui-pdp-price__second-line .andes-money-amount__fraction'),
              mlCents: getText('.ui-pdp-price__second-line .andes-money-amount__cents'),
              amazonOffscreen:
                getText('#corePriceDisplay_desktop_feature_div .a-price .a-offscreen') ||
                getText('.a-price .a-offscreen'),
              amazonWhole: getText('#corePriceDisplay_desktop_feature_div .a-price-whole'),
              amazonFraction: getText('#corePriceDisplay_desktop_feature_div .a-price-fraction'),
              amazonPriceblock: getText('#priceblock_ourprice'),
              metaItempropPrice: getAttr('meta[itemprop="price"]', 'content'),
              metaOgPrice: getAttr('meta[property="og:price:amount"]', 'content'),
              metaProductPrice: getAttr('meta[property="product:price:amount"]', 'content'),
              jsonLdBlocks,
            };
          });

          const extractedPrice = extractPriceFromDomData(targetUrl, domData);
          if (extractedPrice) {
            results.set(targetUrl, extractedPrice);
          }
        } catch (err) {
          console.warn(`[PriceScraper] Falha ao ler ${targetUrl}: ${err.message}`);
        } finally {
          if (page && typeof page.close === 'function') {
            await page.close().catch(() => {});
          }
        }
      })
    );

    if (context && typeof context.close === 'function') {
      await context.close().catch(() => {});
    }
  } catch (err) {
    console.warn(`[PriceScraper] Falha ao iniciar Chromium: ${err.message}`);
  } finally {
    if (browser && typeof browser.close === 'function') {
      await browser.close().catch(() => {});
    }
  }

  return results;
}

module.exports = {
  PLAYWRIGHT_TIMEOUT_MS,
  PLAYWRIGHT_MAX_URLS,
  BLOCKED_RESOURCE_TYPES,
  parsePriceText,
  extractPriceFromDomData,
  scrapePricesWithPlaywright,
};
