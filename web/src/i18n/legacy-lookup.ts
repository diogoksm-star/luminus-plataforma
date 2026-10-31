import { LEGACY_PT } from './legacy-pt';

const own = (key: string) => Object.prototype.hasOwnProperty.call(LEGACY_PT, key) ? LEGACY_PT[key] : undefined;
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
interface Pattern { prefix: string; regex: RegExp; names: string[]; translation: string }
let patterns: Pattern[] | undefined;

/** Only source-authored messages are patterns; captured values are returned unchanged. */
function messagePatterns(): Pattern[] {
  if (patterns) return patterns;
  patterns = [];
  for (const [source, translation] of Object.entries(LEGACY_PT)) {
    if (!/\{__slot\d+\}/.test(source)) continue;
    const parts = source.split(/(\{__slot\d+\})/);
    const names = parts.filter(part => /^\{__slot\d+\}$/.test(part)).map(part => part.slice(1, -1));
    if (names.length > 5 || parts.filter(part => !part.startsWith('{__slot')).join('').trim().length < 14) continue;
    patterns.push({ prefix: parts[0], regex: new RegExp('^' + parts.map(part => /^\{__slot\d+\}$/.test(part) ? '([\\s\\S]*?)' : escape(part)).join('') + '$'), names, translation });
  }
  return patterns.sort((a, b) => b.prefix.length - a.prefix.length);
}

export function lookupLegacy(text: string, dynamic = false): string | undefined {
  const trimmed = text.trim();
  let translated = own(text) ?? own(trimmed);
  if (translated === undefined && dynamic) {
    for (const pattern of messagePatterns()) {
      if (pattern.prefix && !trimmed.startsWith(pattern.prefix)) continue;
      const match = pattern.regex.exec(trimmed);
      if (!match) continue;
      const values = Object.fromEntries(pattern.names.map((name, index) => [name, match[index + 1]]));
      translated = pattern.translation.replace(/\{(__slot\d+)\}/g, (token, name: string) => values[name] ?? token);
      break;
    }
  }
  if (translated === undefined) return undefined;
  return (text.match(/^\s*/)?.[0] ?? '') + translated + (text.match(/\s*$/)?.[0] ?? '');
}
