type Obj = Record<string, unknown>;
export type Finding = { entry: number; area: string; reason: string };

function object(value: unknown): Obj {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid object');
  return value as Obj;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw Error('Invalid list');
  return value;
}

function string(value: unknown): string {
  if (typeof value !== 'string') throw Error('Invalid string');
  return value;
}

const keys = new Set([
  'authorization', 'proxyauthorization', 'cookie', 'setcookie', 'apikey', 'xapikey',
  'password', 'passwd', 'accesstoken', 'refreshtoken', 'idtoken', 'token', 'clientsecret',
  'sessionid', 'email', 'emailaddress',
]);

function sensitive(name: string) {
  return keys.has(name.toLowerCase().replace(/[-_]/g, ''));
}

export function inspect(document: unknown): Finding[] {
  const log = object(object(document).log);
  if (log.version !== '1.2') throw Error('Expected HAR 1.2');
  const results: Finding[] = [];
  for (const [index, raw] of list(log.entries).entries()) {
    const entry = object(raw);
    const request = object(entry.request);
    const response = object(entry.response);
    const add = (area: string, reason: string) => results.push({ entry: index + 1, area, reason });
    function field(area: string, key: string, value: unknown, always = false) {
      if ((always || sensitive(key)) && value !== null && value !== '' && value !== '[REDACTED]') {
        add(area, 'sensitive field');
      }
    }
    function pairs(area: string, data: unknown, always = false) {
      for (const item of list(data)) {
        const pair = object(item);
        if (!('value' in pair)) { add(area, 'review missing value'); continue; }
        field(area, string(pair.name), pair.value, always);
      }
    }
    function body(area: string, rawBody: unknown) {
      if (rawBody === undefined) return;
      const data = object(rawBody);
      if (data.params !== undefined) pairs(area + ' form', data.params);
      if (data._file || data.encoding || (data.text === undefined && typeof data.size === 'number' && data.size > 0)) {
        add(area, 'review encoded or unavailable body');
        return;
      }
      if (data.text === undefined || data.text === '') return;
      const mime = string(data.mimeType).split(';')[0].trim().toLowerCase();
      const text = string(data.text);
      if (mime === 'application/x-www-form-urlencoded') {
        for (const [key, val] of new URLSearchParams(text)) field(area, key, val);
        return;
      }
      if (mime !== 'application/json' && !mime.endsWith('+json')) { add(area, 'review non-JSON body'); return; }
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { add(area, 'review malformed JSON'); return; }
      const stack = [parsed];
      while (stack.length) {
        const current = stack.pop();
        if (!current || typeof current !== 'object') continue;
        for (const [key, val] of Object.entries(current)) {
          field(area, key, val);
          if (val && typeof val === 'object') stack.push(val);
        }
      }
    }
    const url = new URL(string(request.url));
    if (url.username || url.password) add('request URL', 'embedded credentials');
    for (const [key, val] of url.searchParams) field('request URL query', key, val);
    pairs('request query list', request.queryString);
    const redirect = response.redirectURL;

    if (redirect !== undefined && redirect !== '') {
      // A fragment-only redirect can inherit the request's query string.
      // That query has already been checked above.
      const base = new URL(url.href);
      base.search = '';

      const target = typeof redirect === 'string'
        ? URL.parse(redirect, base)
        : null;

      if (target === null) {
        add('response redirect URL', 'review malformed redirect');
      } else {
        for (const [key, value] of target.searchParams) {
          field('response redirect query', key, value);
        }
      }
    }
    for (const [side, data] of [['request', request], ['response', response]] as const) {
      pairs(side + ' headers', data.headers);
      pairs(side + ' cookies', data.cookies, true);
    }
    body('request body', request.postData);
    body('response body', response.content);
  }
  return results;
}
