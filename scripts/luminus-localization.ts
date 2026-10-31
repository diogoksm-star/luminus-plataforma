import ts from 'typescript';
import type { Plugin } from 'vite';

/** Localize public, source-authored display text at build time. Never walk the DOM or user records. */
const DISPLAY = new Set(['label', 'title', 'placeholder', 'aria-label', 'aria-description', 'aria-valuetext', 'alt', 'hint', 'sub', 'empty', 'emptyText', 'text', 'message', 'tooltip', 'heading', 'description', 'caption', 'confirm', 'aria', 'intro', 'help', 'summary', 'reason']);
const MESSAGES = new Set(['toast', 'toastError', 'confirmAsk', 'confirm', 'alert', 'prompt', 'bad', 'notFound', 'HttpError', 'Error']);
const BRANDS = new Set(['HyperLevel', 'GoHighLevel', 'HubSpot', 'Claude', 'Codex', 'ChatGPT', 'OpenAI', 'Anthropic', 'Stripe', 'Twilio', 'Google', 'Gmail', 'Outlook', 'Microsoft', 'Apple', 'GitHub', 'WhatsApp', 'Instagram', 'Messenger', 'Facebook', 'Telegram', 'Discord', 'Slack', 'Zapier', 'Make', 'Zoom', 'Teams', 'Jitsi', 'Brevo', 'Mailgun', 'Postmark', 'Resend', 'Hostinger', 'Cloudflare', 'Android', 'iPhone', 'iPad', 'iOS', 'Windows', 'Linux', 'Chrome', 'Edge', 'Firefox', 'Safari', 'TikTok', 'YouTube', 'LinkedIn', 'Supabase', 'PostgreSQL', 'SQLite', 'Node.js', 'React', 'TypeScript', 'n8n', 'Kommo', 'ClickUp', 'Notion', 'Respondi']);
const GERMAN = /[äöüÄÖÜß]|\b(und|oder|nicht|kein|keine|keinen|mit|für|von|zum|zur|der|die|das|den|dem|des|ein|eine|ist|sind|wird|werden|auf|aus|bei|nach|noch|schon|alle|alles|jetzt|bitte|hier|dein|deine|dich|dir|du|ich|wir|im|bis|ohne|gibt|kann|soll|muss|neu|neue|neuer|neues|wählen|speichern|anlegen|bearbeiten|zurück|weiter|abbrechen|senden|suchen|wenn|dann|auch|nur|mehr|heute|gestern|morgen|Woche|Monat|Jahr)\b/i;
const CODE_KEYS = /^(id|key|type|kind|status|state|mode|role|name|slug|path|url|href|src|icon|className|class|event|action|trigger|method|field|value|defaultValue|permission|permissions|format|scope|category|provider|model|color|tone|unit|currency|lang|locale|timezone|selector|component|variant|size|align|position|channel|endpoint|contentType|mime|table|column|operator|op|order|sort|dir|tab|route|query|token|secret)$/;

export interface DisplayText { text: string; start: number; end: number; kind: 'text' | 'attribute' | 'expression' | 'template' }
export interface DisplayScan { texts: DisplayText[]; source: ts.SourceFile }
const callee = (node: ts.Expression): string => ts.isIdentifier(node) ? node.text : ts.isPropertyAccessExpression(node) ? node.name.text : '';
const property = (node: ts.PropertyName) => ts.isIdentifier(node) || ts.isStringLiteral(node) ? node.text : '';

export function humanText(value: string): boolean {
  const text = value.trim();
  if (!/\p{L}{2}/u.test(text) || BRANDS.has(text) || /^[A-Z0-9_ ./+-]{1,15}$/.test(text)) return false;
  if (/^(https?:|mailto:|tel:|data:|\/|\.|#|--|\$|<\w|\{\{|\[\{|SELECT\s|INSERT\s|UPDATE\s|CREATE\s|DELETE\s|ALTER\s)/i.test(text)) return false;
  if (/^[a-z\d]+(?:[_./:@-][a-z\d]+)+$/i.test(text) && !/\s/.test(text)) return false;
  if (/[;{}]\s*(?:const |function |return |=>)|=>|\b(?:px|rem|vh|vw)\b|^\w+\(.*\)$/.test(text)) return false;
  return text.length <= 12000;
}

/** Match React's whitespace treatment, keeping significant spaces around inline children. */
function jsxWhitespace(value: string): string {
  const lines = value.split(/\r\n|\n|\r/);
  let last = 0;
  for (let i = 0; i < lines.length; i++) if (/\S/.test(lines[i])) last = i;
  let result = '';
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/\t/g, ' ');
    if (i !== 0) line = line.replace(/^ +/, '');
    if (i !== lines.length - 1) line = line.replace(/ +$/, '');
    if (line) result += line + (i !== last ? ' ' : '');
  }
  return decodeJsxEntities(result);
}

function decodeJsxEntities(value: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', middot: '·', hellip: '…', ndash: '–', mdash: '—', times: '×', rarr: '→', larr: '←' };
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, key: string) => {
    if (key.startsWith('#')) {
      const number = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return number >= 0 && number <= 0x10ffff ? String.fromCodePoint(number) : whole;
    }
    return named[key] ?? whole;
  });
}

function protectedElement(node: ts.Node, source: ts.SourceFile): boolean {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxElement(p) && /^(code|pre|script|style|CodeBox)$/.test(p.openingElement.tagName.getText(source))) return true;
    if (ts.isJsxExpression(p)) break;
  }
  return false;
}

export function scanDisplayText(code: string, filename: string, server = false): DisplayScan {
  const source = ts.createSourceFile(filename, code, ts.ScriptTarget.Latest, true, filename.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  if (code.includes('// luminus-native-pt:')) return { texts: [], source };
  const texts: DisplayText[] = [];
  const translators = new Set(['t', 'tr', 'useT', 'legacyText', '__luminusText']);
  const identify = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isCallExpression(node.initializer) && ['tr', 'useT'].includes(callee(node.initializer.expression))) translators.add(node.name.text);
    node.forEachChild(identify);
  };
  identify(source);
  const context = (node: ts.Node): { visible: boolean; force?: boolean } => {
    let current = node;
    while (current.parent && (ts.isConditionalExpression(current.parent) || ts.isParenthesizedExpression(current.parent) || (ts.isBinaryExpression(current.parent) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.PlusToken].includes(current.parent.operatorToken.kind)))) {
      if (ts.isConditionalExpression(current.parent) && current.parent.condition === current) return { visible: false };
      current = current.parent;
    }
    const parent = current.parent;
    if (!parent) return { visible: false };
    if (ts.isJsxAttribute(parent)) return { visible: DISPLAY.has(parent.name.getText(source)), force: true };
    if (ts.isJsxExpression(parent)) {
      return ts.isJsxAttribute(parent.parent)
        ? { visible: DISPLAY.has(parent.parent.name.getText(source)), force: true }
        : { visible: !protectedElement(parent, source), force: true };
    }
    if (ts.isPropertyAssignment(parent) && parent.initializer === current) {
      const key = property(parent.name);
      if (DISPLAY.has(key)) return { visible: true, force: true };
      if (server && key === 'name' && ts.isStringLiteralLike(current) && (GERMAN.test(current.text) || /^[A-ZÄÖÜ][\p{L} -]+$/u.test(current.text))) return { visible: true };
      if (CODE_KEYS.test(key)) return { visible: false };
      return { visible: !server };
    }
    if (ts.isArrayLiteralExpression(parent)) {
      // Never translate tuple keys. Translate a tuple's display slot; plain enum arrays stay intact.
      if (parent.elements.length === 2 && parent.elements[1] === current && ts.isStringLiteralLike(parent.elements[0]) && !(ts.isStringLiteralLike(current) && /^[a-z][a-z0-9_.:-]*$/.test(current.text))) return { visible: true, force: true };
      return { visible: false };
    }
    if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
      const name = callee(parent.expression);
      return { visible: MESSAGES.has(name) || name === 'seg', force: MESSAGES.has(name) };
    }
    if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name) && DISPLAY.has(parent.name.text)) return { visible: true };
    // A string assigned directly to a variable is not automatically display text.
    return { visible: false };
  };
  const add = (node: ts.Node, text: string, kind: DisplayText['kind']) => {
    if (humanText(text)) texts.push({ text, start: node.getStart(source), end: node.end, kind });
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isCallExpression(node) && (translators.has(callee(node.expression)) || (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && translators.has(node.expression.expression.text)))) return;
    if (ts.isJsxText(node)) {
      if (!protectedElement(node, source)) add(node, jsxWhitespace(node.text), 'text');
      return;
    }
    if (ts.isStringLiteralLike(node) && !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)) {
      const info = context(node);
      if (info.visible && (info.force || GERMAN.test(node.text) || /^[A-ZÄÖÜ][\p{L} -]+[.!?:…]?$/u.test(node.text.trim()))) {
        const kind = ts.isJsxAttribute(node.parent) ? 'attribute' : 'expression';
        add(node, kind === 'attribute' ? decodeJsxEntities(node.text) : node.text, kind);
      }
      return;
    }
    if (ts.isTemplateExpression(node)) {
      const info = context(node);
      if (info.visible) {
        const text = node.head.text + node.templateSpans.map((span, i) => `{__slot${i}}${span.literal.text}`).join('');
        add(node, text, 'template');
        // Source expressions may contain labels too; the outer translation handles only its own literal pieces.
        return;
      }
    }
    node.forEachChild(visit);
  };
  visit(source);
  return { texts, source };
}

export function localizeDisplaySource(code: string, filename: string, known: Set<string>): { code: string; count: number } {
  if (code.includes('// luminus-native-pt:')) return { code, count: 0 };
  const scan = scanDisplayText(code, filename);
  const edits = scan.texts.filter(text => known.has(text.text.trim()));
  const labels: { start: number; end: number; expression: string }[] = [];
  const collectLabels = (node: ts.Node) => {
    if (ts.isJsxExpression(node) && node.expression) {
      const expr = node.expression;
      const holder = node.parent;
      const display = !ts.isJsxAttribute(holder) || DISPLAY.has(holder.name.getText(scan.source));
      const label = ts.isPropertyAccessExpression(expr) ? expr.name.text : ts.isIdentifier(expr) ? expr.text : '';
      if (display && ['label', 'hint', 'placeholder', 'tooltip', 'caption', 'helpText'].includes(label)) {
        labels.push({ start: expr.getStart(scan.source), end: expr.end, expression: `__luminusDisplay(${expr.getText(scan.source)})` });
      }
    }
    node.forEachChild(collectLabels);
  };
  collectLabels(scan.source);
  if (!edits.length && !labels.length) return { code, count: 0 };
  let output = code;
  const replacements = labels.slice();
  for (const edit of edits) {
    let expression: string;
    if (edit.kind === 'template') {
      const node = findNode(scan.source, edit.start) as ts.TemplateExpression;
      const vars = node.templateSpans.map((span, i) => `__slot${i}: (${span.expression.getText(scan.source)})`).join(', ');
      expression = `__luminusText(${JSON.stringify(edit.text)}, { ${vars} })`;
    } else expression = `__luminusText(${JSON.stringify(edit.text)})`;
    replacements.push({ start: edit.start, end: edit.end, expression: edit.kind === 'text' || edit.kind === 'attribute' ? `{${expression}}` : expression });
  }
  for (const edit of replacements.sort((a, b) => b.start - a.start)) output = output.slice(0, edit.start) + edit.expression + output.slice(edit.end);
  return { code: `import { legacyText as __luminusText, legacyDisplay as __luminusDisplay } from '/src/i18n/index';\n${output}`, count: edits.length + labels.length };
}

function findNode(source: ts.SourceFile, start: number): ts.Node {
  let found: ts.Node = source;
  const visit = (node: ts.Node) => {
    if (ts.isTemplateExpression(node) && node.getStart(source) === start) found = node;
    if (node.pos <= start && node.end > start) node.forEachChild(visit);
  };
  visit(source);
  return found;
}

export function luminusLocalizationPlugin(known: Set<string>): Plugin {
  return {
    name: 'luminus-public-display-text',
    enforce: 'pre',
    transform(code, id) {
      const path = id.replace(/\\/g, '/').split('?')[0];
      if (!/\/web\/src\/.*\.tsx?$/.test(path) || /\/i18n\//.test(path) || path.endsWith('.d.ts')) return;
      const transformed = localizeDisplaySource(code, path, known);
      if (transformed.count) return { code: transformed.code, map: null };
    },
  };
}
