import type { ColType, Column, Row } from './types';

export type FormulaValue = string | number | boolean | null;

type Node =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'null' }
  | { kind: 'field'; name: string }
  | { kind: 'unary'; op: string; arg: Node }
  | { kind: 'binary'; op: string; left: Node; right: Node }
  | { kind: 'call'; name: string; args: Node[] };

type Token = { type: 'num' | 'str' | 'field' | 'ident' | 'op' | 'lparen' | 'rparen' | 'comma'; value: string; pos: number };

export class FormulaError extends Error {
  pos: number;
  constructor(message: string, pos = 0) {
    super(message);
    this.name = 'FormulaError';
    this.pos = pos;
  }
}

export function formulaErrorText(e: unknown): string {
  if (e instanceof FormulaError) return `${e.message}${e.pos ? ` (character ${e.pos + 1})` : ''}`;
  return e instanceof Error ? e.message : 'Invalid formula';
}

const OPS = ['>=', '<=', '!=', '<>', '==', '&&', '||', '+', '-', '*', '/', '%', '^', '>', '<', '='];

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '[') {
      const end = source.indexOf(']', i + 1);
      if (end < 0) throw new FormulaError('Unclosed [column reference', i);
      const name = source.slice(i + 1, end).trim();
      if (!name) throw new FormulaError('Empty column reference', i);
      tokens.push({ type: 'field', value: name, pos: i });
      i = end + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let value = '';
      let closed = false;
      i++;
      while (i < source.length) {
        const c = source[i];
        if (c === '\\' && i + 1 < source.length) {
          value += source[i + 1];
          i += 2;
          continue;
        }
        if (c === quote) {
          i++;
          closed = true;
          break;
        }
        value += c;
        i++;
      }
      if (!closed) throw new FormulaError('Unclosed text value', i);
      tokens.push({ type: 'str', value, pos: i });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(source[i + 1] ?? ''))) {
      const match = /^\d*\.?\d+(?:[eE][+-]?\d+)?/.exec(source.slice(i));
      if (!match) throw new FormulaError('Invalid number', i);
      tokens.push({ type: 'num', value: match[0], pos: i });
      i += match[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i));
      if (!match) throw new FormulaError('Invalid name', i);
      tokens.push({ type: 'ident', value: match[0], pos: i });
      i += match[0].length;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch, pos: i++ });
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch, pos: i++ });
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch, pos: i++ });
      continue;
    }
    const op = OPS.find((candidate) => source.startsWith(candidate, i));
    if (op) {
      tokens.push({ type: 'op', value: op, pos: i });
      i += op.length;
      continue;
    }
    throw new FormulaError(`Unexpected character "${ch}"`, i);
  }
  return tokens;
}

class Parser {
  private tokens: Token[];
  private pos = 0;
  fields = new Set<string>();

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek() {
    return this.tokens[this.pos];
  }

  private next() {
    return this.tokens[this.pos++];
  }

  private matchOp(...ops: string[]) {
    const token = this.peek();
    if (token?.type === 'op' && ops.includes(token.value)) {
      this.pos++;
      return token.value;
    }
    return null;
  }

  private expect(type: Token['type'], message: string) {
    const token = this.peek();
    if (!token || token.type !== type) throw new FormulaError(message, token?.pos ?? 0);
    this.pos++;
    return token;
  }

  parse() {
    const node = this.parseOr();
    const rest = this.peek();
    if (rest) throw new FormulaError(`Unexpected "${rest.value}"`, rest.pos);
    return node;
  }

  private parseOr(): Node {
    let left = this.parseAnd();
    while (this.matchOp('||')) left = { kind: 'binary', op: '||', left, right: this.parseAnd() };
    return left;
  }

  private parseAnd(): Node {
    let left = this.parseComparison();
    while (this.matchOp('&&')) left = { kind: 'binary', op: '&&', left, right: this.parseComparison() };
    return left;
  }

  private parseComparison(): Node {
    let left = this.parseAdditive();
    const op = this.matchOp('==', '=', '!=', '<>', '>=', '<=', '>', '<');
    if (op) left = { kind: 'binary', op: op === '=' ? '==' : op === '<>' ? '!=' : op, left, right: this.parseAdditive() };
    return left;
  }

  private parseAdditive(): Node {
    let left = this.parseMultiplicative();
    let op = this.matchOp('+', '-');
    while (op) {
      left = { kind: 'binary', op, left, right: this.parseMultiplicative() };
      op = this.matchOp('+', '-');
    }
    return left;
  }

  private parseMultiplicative(): Node {
    let left = this.parseUnary();
    let op = this.matchOp('*', '/', '%');
    while (op) {
      left = { kind: 'binary', op, left, right: this.parseUnary() };
      op = this.matchOp('*', '/', '%');
    }
    return left;
  }

  private parseUnary(): Node {
    const op = this.matchOp('-', '+', '!');
    if (op) return { kind: 'unary', op, arg: this.parseUnary() };
    return this.parsePower();
  }

  private parsePower(): Node {
    const left = this.parsePrimary();
    if (this.matchOp('^')) return { kind: 'binary', op: '^', left, right: this.parseUnary() };
    return left;
  }

  private parsePrimary(): Node {
    const token = this.next();
    if (!token) throw new FormulaError('Expected a value');
    if (token.type === 'num') return { kind: 'num', value: Number(token.value) };
    if (token.type === 'str') return { kind: 'str', value: token.value };
    if (token.type === 'field') {
      this.fields.add(token.value);
      return { kind: 'field', name: token.value };
    }
    if (token.type === 'ident') {
      const upper = token.value.toUpperCase();
      if (upper === 'TRUE') return { kind: 'bool', value: true };
      if (upper === 'FALSE') return { kind: 'bool', value: false };
      if (upper === 'NULL') return { kind: 'null' };
      if (this.peek()?.type === 'lparen') {
        this.next();
        const args: Node[] = [];
        if (this.peek()?.type !== 'rparen') {
          args.push(this.parseOr());
          while (this.peek()?.type === 'comma') {
            this.next();
            args.push(this.parseOr());
          }
        }
        this.expect('rparen', 'Missing closing parenthesis');
        return { kind: 'call', name: upper, args };
      }
      throw new FormulaError(`Unknown name "${token.value}". Wrap column names in [ ].`, token.pos);
    }
    if (token.type === 'lparen') {
      const node = this.parseOr();
      this.expect('rparen', 'Missing closing parenthesis');
      return node;
    }
    throw new FormulaError(`Unexpected "${token.value}"`, token.pos);
  }
}

export function parseFormula(formula: string): { ast: Node; fields: Set<string> } {
  if (!formula.trim()) throw new FormulaError('Enter a formula');
  const parser = new Parser(tokenize(formula));
  const ast = parser.parse();
  return { ast, fields: parser.fields };
}

function asNumber(value: FormulaValue): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value === null) return NaN;
  const text = String(value).trim();
  if (text === '') return NaN;
  return Number(text);
}

function asText(value: FormulaValue): string {
  return value === null || value === undefined ? '' : String(value);
}

function asBool(value: FormulaValue): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0 && Number.isFinite(value);
  if (value === null) return false;
  const text = String(value).trim().toLowerCase();
  return text !== '' && text !== '0' && text !== 'false' && text !== 'no';
}

function finite(value: number): number | null {
  return Number.isFinite(value) ? Math.round(value * 1e10) / 1e10 : null;
}

function dateParts(value: FormulaValue): [number, number, number] | null {
  const text = asText(value).trim();
  const direct = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (direct) return [Number(direct[1]), Number(direct[2]), Number(direct[3])];
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
}

function compare(left: FormulaValue, right: FormulaValue, op: string): boolean {
  const leftNumeric = typeof left === 'number' || typeof left === 'boolean' ||
    (typeof left === 'string' && left.trim() !== '' && Number.isFinite(Number(left)));
  const rightNumeric = typeof right === 'number' || typeof right === 'boolean' ||
    (typeof right === 'string' && right.trim() !== '' && Number.isFinite(Number(right)));
  if (leftNumeric && rightNumeric) {
    const a = asNumber(left);
    const b = asNumber(right);
    switch (op) {
      case '==': return a === b;
      case '!=': return a !== b;
      case '>': return a > b;
      case '>=': return a >= b;
      case '<': return a < b;
      case '<=': return a <= b;
    }
  }
  const a = asText(left);
  const b = asText(right);
  switch (op) {
    case '==': return a === b;
    case '!=': return a !== b;
    case '>': return a > b;
    case '>=': return a >= b;
    case '<': return a < b;
    case '<=': return a <= b;
  }
  return false;
}

type EvalEnv = { rows: Row[]; index: number; cache: WeakMap<Node, FormulaValue[]> };

const WINDOW_FUNCTIONS = new Set(['RUNNINGSUM', 'RUNNINGAVG', 'MOVINGAVG', 'RANK', 'PCTOFTOTAL', 'LAG', 'LEAD']);

/** Materializes a window argument across every row, once per formula run. */
function seriesFor(arg: Node, env: EvalEnv): FormulaValue[] {
  const cached = env.cache.get(arg);
  if (cached) return cached;
  const values = env.rows.map((candidate, index) =>
    evaluate(arg, candidate, { rows: env.rows, index, cache: env.cache })
  );
  env.cache.set(arg, values);
  return values;
}

function evaluate(node: Node, row: Row, env?: EvalEnv): FormulaValue {
  const ev = (target: Node) => evaluate(target, row, env);
  switch (node.kind) {
    case 'num': return node.value;
    case 'str': return node.value;
    case 'bool': return node.value;
    case 'null': return null;
    case 'field': return row[node.name] ?? null;
    case 'unary': {
      if (node.op === '!') return !asBool(ev(node.arg));
      const value = asNumber(ev(node.arg));
      return Number.isFinite(value) ? (node.op === '-' ? -value : value) : null;
    }
    case 'binary': {
      if (node.op === '&&') return asBool(ev(node.left)) && asBool(ev(node.right));
      if (node.op === '||') return asBool(ev(node.left)) || asBool(ev(node.right));
      const left = ev(node.left);
      const right = ev(node.right);
      if (['==', '!=', '>', '>=', '<', '<='].includes(node.op)) return compare(left, right, node.op);
      if (node.op === '+') {
        if (typeof left === 'string' || typeof right === 'string') return asText(left) + asText(right);
        return finite(asNumber(left) + asNumber(right));
      }
      const a = asNumber(left);
      const b = asNumber(right);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
      if (node.op === '-') return finite(a - b);
      if (node.op === '*') return finite(a * b);
      if (node.op === '/') return b === 0 ? null : finite(a / b);
      if (node.op === '%') return b === 0 ? null : finite(a % b);
      if (node.op === '^') return finite(Math.pow(a, b));
      return null;
    }
    case 'call': {
      const name = node.name;
      if (name === 'IF') {
        const [condition, whenTrue, whenFalse] = node.args;
        if (!condition) return null;
        return asBool(ev(condition)) ? (whenTrue ? ev(whenTrue) : null) : (whenFalse ? ev(whenFalse) : null);
      }
      if (name === 'COALESCE') {
        for (const arg of node.args) {
          const value = ev(arg);
          if (value !== null && value !== '') return value;
        }
        return null;
      }
      if (name === 'AND') return node.args.every((arg) => asBool(ev(arg)));
      if (name === 'OR') return node.args.some((arg) => asBool(ev(arg)));
      if (name === 'NOT') return !asBool(ev(node.args[0]));
      if (name === 'TODAY') return new Date().toISOString().slice(0, 10);
      if (name === 'DATE') {
        const [y, m, d] = node.args.map((arg) => asNumber(ev(arg)));
        if (![y, m, d].every(Number.isFinite)) return null;
        return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
      if (WINDOW_FUNCTIONS.has(name)) {
        if (!env) throw new FormulaError(`${name}() needs the whole table and is not available in this context`);
        const target = node.args[0];
        if (!target) throw new FormulaError(`${name}() needs a value`);
        const series = seriesFor(target, env);
        const index = env.index;
        const numbers = series.map(asNumber);
        if (name === 'LAG' || name === 'LEAD') {
          const requested = node.args[1] ? asNumber(ev(node.args[1])) : 1;
          const offset = Math.max(1, Math.round(Number.isFinite(requested) ? requested : 1));
          const source = name === 'LAG' ? index - offset : index + offset;
          return source >= 0 && source < series.length ? series[source] : null;
        }
        if (name === 'RANK') {
          const current = numbers[index];
          if (!Number.isFinite(current)) return null;
          let rank = 1;
          for (const number of numbers) if (Number.isFinite(number) && number < current) rank++;
          return rank;
        }
        if (name === 'PCTOFTOTAL') {
          const total = numbers.reduce((acc, number) => (Number.isFinite(number) ? acc + number : acc), 0);
          const current = numbers[index];
          if (!total || !Number.isFinite(current)) return null;
          return finite((current / total) * 100);
        }
        const widthArg = name === 'MOVINGAVG' && node.args[1] ? asNumber(ev(node.args[1])) : 3;
        const width = Math.max(1, Math.round(Number.isFinite(widthArg) ? widthArg : 3));
        const start = name === 'MOVINGAVG' ? Math.max(0, index - width + 1) : 0;
        const window = numbers.slice(start, index + 1).filter((number) => Number.isFinite(number));
        if (!window.length) return null;
        const total = window.reduce((acc, number) => acc + number, 0);
        return finite(name === 'RUNNINGAVG' || name === 'MOVINGAVG' ? total / window.length : total);
      }
      const args = node.args.map((arg) => ev(arg));
      switch (name) {
        case 'ABS': return finite(Math.abs(asNumber(args[0])));
        case 'ROUND': {
          const value = asNumber(args[0]);
          const digits = Math.max(0, Math.min(10, Math.round(asNumber(args[1] ?? 0))));
          if (!Number.isFinite(value)) return null;
          const factor = Math.pow(10, digits);
          return finite(Math.round(value * factor) / factor);
        }
        case 'CEIL': return finite(Math.ceil(asNumber(args[0])));
        case 'FLOOR': return finite(Math.floor(asNumber(args[0])));
        case 'SQRT': {
          const value = asNumber(args[0]);
          return value < 0 ? null : finite(Math.sqrt(value));
        }
        case 'EXP': return finite(Math.exp(asNumber(args[0])));
        case 'LN': {
          const value = asNumber(args[0]);
          return value <= 0 ? null : finite(Math.log(value));
        }
        case 'LOG10': {
          const value = asNumber(args[0]);
          return value <= 0 ? null : finite(Math.log10(value));
        }
        case 'POWER': return finite(Math.pow(asNumber(args[0]), asNumber(args[1])));
        case 'MIN': {
          const nums = args.map(asNumber).filter(Number.isFinite);
          return nums.length ? finite(Math.min(...nums)) : null;
        }
        case 'MAX': {
          const nums = args.map(asNumber).filter(Number.isFinite);
          return nums.length ? finite(Math.max(...nums)) : null;
        }
        case 'CONCAT': return args.map(asText).join('');
        case 'UPPER': return asText(args[0]).toUpperCase();
        case 'LOWER': return asText(args[0]).toLowerCase();
        case 'TRIM': return asText(args[0]).trim();
        case 'LEN': return asText(args[0]).length;
        case 'LEFT': return asText(args[0]).slice(0, Math.max(0, Math.round(asNumber(args[1]))));
        case 'RIGHT': {
          const n = Math.max(0, Math.round(asNumber(args[1])));
          return n === 0 ? '' : asText(args[0]).slice(-n);
        }
        case 'ISNULL':
        case 'ISBLANK': {
          const value = args[0];
          return value === null || value === undefined || asText(value).trim() === '';
        }
        case 'YEAR': {
          const parts = dateParts(args[0]);
          return parts ? parts[0] : null;
        }
        case 'MONTH': {
          const parts = dateParts(args[0]);
          return parts ? parts[1] : null;
        }
        case 'DAY': {
          const parts = dateParts(args[0]);
          return parts ? parts[2] : null;
        }
        default:
          throw new FormulaError(`Unknown function ${name}()`);
      }
    }
  }
}

export function inferColumnType(values: FormulaValue[]): ColType {
  const present = values.filter((value) => value !== null && value !== '');
  if (!present.length) return 'string';
  if (present.every((value) => typeof value === 'number' && Number.isFinite(value))) return 'number';
  if (present.every((value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)))) return 'date';
  return 'string';
}

function coerce(value: FormulaValue, type: ColType): any {
  if (value === null || value === undefined || value === '') return type === 'number' ? null : '';
  if (type === 'number') {
    const number = asNumber(value);
    return Number.isFinite(number) ? number : null;
  }
  if (type === 'date') {
    const text = asText(value);
    const time = Date.parse(text);
    return Number.isNaN(time) ? '' : new Date(time).toISOString().slice(0, 10);
  }
  return asText(value);
}

export type FormulaResult = { values: any[]; type: ColType; error?: string };

export function computeFormula(
  rows: Row[],
  columns: Column[],
  formula: string,
  requested: 'auto' | ColType = 'auto'
): FormulaResult {
  try {
    const { ast, fields } = parseFormula(formula);
    const known = new Set(columns.map((column) => column.name));
    for (const field of fields) {
      if (!known.has(field)) throw new FormulaError(`Unknown column [${field}]`);
    }
    const raw: FormulaValue[] = [];
    const env: EvalEnv = { rows, index: 0, cache: new WeakMap() };
    for (let i = 0; i < rows.length; i++) {
      try {
        env.index = i;
        raw.push(evaluate(ast, rows[i], env));
      } catch (e) {
        throw new FormulaError(`Row ${i + 1}: ${formulaErrorText(e)}`);
      }
    }
    const type = requested === 'auto' ? inferColumnType(raw) : requested;
    return { values: raw.map((value) => coerce(value, type)), type };
  } catch (e) {
    return { values: [], type: requested === 'auto' ? 'string' : requested, error: formulaErrorText(e) };
  }
}

export const FORMULA_FUNCTIONS = [
  'IF, AND, OR, NOT, ISNULL',
  'ABS, ROUND, CEIL, FLOOR, SQRT, POWER, EXP, LN, LOG10, MIN, MAX',
  'CONCAT, UPPER, LOWER, TRIM, LEN, LEFT, RIGHT',
  'YEAR, MONTH, DAY, DATE, TODAY',
  'Window: RUNNINGSUM, RUNNINGAVG, MOVINGAVG, RANK, PCTOFTOTAL, LAG, LEAD',
];
