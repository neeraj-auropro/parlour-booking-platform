// LNG-002 V-1: find user-visible English typed into a screen or helper's source (it belongs in the message files).
// Parses the code with the TypeScript compiler, so comments, imports and types are never mistaken for text.
import ts from 'typescript'

/** JSX attributes and object properties whose value is shown or read out: any letters in them are text. */
const TEXT_NAMES = new Set([
  'aria-label',
  'aria-valuetext',
  'aria-description',
  'aria-roledescription',
  'aria-placeholder',
  'placeholder',
  'title',
  'alt',
  'label',
  'text',
  'message',
  'why',
  'hint',
  'description',
  'error',
  'heading',
  'subtitle',
  'caption',
])
/** JSX attributes that hold code, never text: class names, routes, ids, link types, input settings. */
const CODE_ATTRS =
  /^(className|class|rel|role|type|id|key|href|to|src|srcSet|sizes|target|name|htmlFor|lang|dir|pattern|inputMode|autoComplete|enterKeyHint|loading|decoding|method|form|data-.*)$/
/** Calls whose string arguments are never shown: message keys, logs, thrown errors and DOM selectors. */
const SILENT_CALLS = new Set([
  't',
  'translate',
  'log',
  'Error',
  'TypeError',
  'RangeError',
  'querySelector',
  'querySelectorAll',
  'closest',
  'matches',
])

const KEY = /^[a-z][\w-]*(\.[\w-]+)+$/ // home.bookNow
const CODE_TOKEN = /^[^\s]*[/_:@#=\\[\]{}()<>|]|^[a-z0-9]+(-[a-z0-9]+)+$|^\d/ // paths, urls, ids, class names, css
/** A Tailwind-ish class list: every token lower-case code (with a dash, colon, digit or bracket) or a known utility. */
const UTILITY =
  /^(flex|grid|block|inline|hidden|contents|relative|absolute|fixed|sticky|static|truncate|underline|italic|uppercase|lowercase|capitalize|border|rounded|shadow|grow|shrink|transition|transform|container|isolate|invisible|visible|outline|ring|resize|antialiased|peer|group|disabled|sr-only)$/
const classShaped = (s: string) =>
  s.trim() !== '' &&
  s
    .trim()
    .split(/\s+/)
    .filter((w) => w !== '{}') // a template's ${…}
    .every((w) => /^[!-]?[a-z0-9]/.test(w) && (/[-:[\]/0-9.]/.test(w) || UTILITY.test(w)) && !/[A-Z]/.test(w))

/** True when a literal reads like prose: two words, a capitalised word, or a sentence ending. */
export function looksLikeProse(s: string): boolean {
  const t = s.trim()
  if (!/[A-Za-z]/.test(t) || KEY.test(t) || classShaped(t)) return false
  if (!/\s/.test(t) && CODE_TOKEN.test(t)) return false
  if (/[A-Za-z]{1,}[ \u00a0]+[A-Za-z]{1,}/.test(t)) return true
  if (/^[A-Z][a-z]/.test(t) && !/^[A-Z][a-z]+[A-Z0-9]\w*$/.test(t)) return true // 'Booked', not 'NotFound'
  return /[A-Za-z][.?!…]$/.test(t)
}

/** Any letters, unless it is a message key or a code token: for places that are always shown. */
const shownText = (s: string) => /[A-Za-z]/.test(s) && !KEY.test(s.trim()) && !(s.trim() && classShaped(s))

function calleeName(call: ts.CallExpression | ts.NewExpression): string {
  const e = call.expression
  if (ts.isIdentifier(e)) return e.text
  if (ts.isPropertyAccessExpression(e))
    return ts.isIdentifier(e.expression) && e.expression.text === 'console' ? 'console.' : e.name.text
  return ''
}
const nameOf = (n: ts.PropertyName | ts.JsxAttributeName) =>
  ts.isIdentifier(n) || ts.isStringLiteral(n) ? n.text : ts.isJsxNamespacedName(n) ? n.name.text : n.getText()

/**
 * Where a literal sits: skipped (never shown), shown (a JSX child or a text attribute/property, reached only
 * through ternaries, `&&`/`||`/`??` and templates) or other (judged by looksLikeProse).
 */
function placeOf(node: ts.Node): 'skip' | 'shown' | 'other' {
  let direct = true // only passed through value-preserving expressions so far
  for (let child: ts.Node = node, p = node.parent; !ts.isSourceFile(child); child = p, p = p.parent) {
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isTypeNode(p))
      return 'skip'
    if (ts.isCaseClause(p) || (ts.isElementAccessExpression(p) && p.argumentExpression === child))
      return 'skip'
    if ((ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p)) && p.name === child) return 'skip'
    if (
      ts.isBinaryExpression(p) &&
      /^(===|!==|==|!=|in|instanceof)$/.test(ts.tokenToString(p.operatorToken.kind) ?? '')
    )
      return 'skip'
    if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
      const name = calleeName(p)
      if (name === 'console.' || SILENT_CALLS.has(name)) return 'skip'
      if (ts.isCallExpression(p) && p.expression.kind === ts.SyntaxKind.ImportKeyword) return 'skip'
      direct = false
    } else if (ts.isJsxAttribute(p)) {
      if (CODE_ATTRS.test(nameOf(p.name))) return 'skip'
      return direct && TEXT_NAMES.has(nameOf(p.name)) ? 'shown' : 'other'
    } else if (ts.isJsxExpression(p)) {
      if (direct && (ts.isJsxElement(p.parent) || ts.isJsxFragment(p.parent))) return 'shown'
    } else if (ts.isPropertyAssignment(p)) {
      return direct && TEXT_NAMES.has(nameOf(p.name)) ? 'shown' : 'other'
    } else if (ts.isConditionalExpression(p)) {
      if (p.condition === child) direct = false
    } else if (ts.isBinaryExpression(p)) {
      if (!/^(&&|\|\||\?\?)$/.test(ts.tokenToString(p.operatorToken.kind) ?? '')) direct = false
    } else if (
      !ts.isParenthesizedExpression(p) &&
      !ts.isTemplateSpan(p) &&
      !ts.isTemplateExpression(p) &&
      !ts.isAsExpression(p) &&
      !ts.isSatisfiesExpression(p)
    ) {
      direct = false
    }
    if (ts.isStatement(p) || ts.isVariableDeclaration(p)) return 'other'
  }
  return 'other'
}

/** Every hard-coded user-visible text in `code`, as `line: text`. `.ts` and `.tsx` (JSX) both work. */
export function hardcodedText(code: string, fileName = 'file.tsx'): string[] {
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, kind)
  const found: string[] = []
  const add = (node: ts.Node, text: string) =>
    found.push(
      `${String(source.getLineAndCharacterOfPosition(node.getStart()).line + 1)}: ${text.trim().slice(0, 70)}`,
    )
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      if (/[A-Za-z]/.test(node.text.replace(/&\w+;/g, ''))) add(node, node.text)
    } else if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateExpression(node)
    ) {
      const text = ts.isTemplateExpression(node)
        ? [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('{}')
        : node.text
      const place = placeOf(node)
      if (
        place === 'shown'
          ? shownText(text) || looksLikeProse(text)
          : place === 'other' && looksLikeProse(text)
      )
        add(node, text)
      if (ts.isTemplateExpression(node)) for (const span of node.templateSpans) visit(span.expression)
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}
