const crypto = require('crypto');
const { getPool, withTransaction, registerSchemaInitializer } = require('@/config/database');

import type { Pool, PoolClient } from 'pg';

export type SortDirection = 1 | -1 | 'asc' | 'desc' | 'ascending' | 'descending';

export interface FieldSpec {
  type?: unknown;
  default?: unknown;
  required?: boolean | [boolean, string] | ((this: any) => boolean);
  enum?: unknown[];
  min?: number | [number, string];
  trim?: boolean;
  lowercase?: boolean;
  uppercase?: boolean;
  ref?: string;
  autopopulate?: boolean;
  index?: boolean;
  unique?: boolean;
  _isSchema?: boolean;
  _isMixed?: boolean;
  _isObjectId?: boolean;
  _isArray?: boolean;
  _itemSpec?: FieldSpec;
  _nested?: Record<string, FieldSpec>;
  _subSchema?: PgSchema;
}

class ObjectIdMarker {}
class MixedMarker {}

export class PgObjectId {
  private readonly value: string;

  constructor(id?: string | PgObjectId) {
    if (id instanceof PgObjectId) {
      this.value = id.value;
    } else if (typeof id === 'string' && id.trim()) {
      this.value = id.trim();
    } else {
      this.value = crypto.randomBytes(12).toString('hex');
    }
  }

  toString(): string {
    return this.value;
  }

  toHexString(): string {
    return this.value;
  }

  toJSON(): string {
    return this.value;
  }

  equals(other: unknown): boolean {
    if (other === null || other === undefined) return false;
    return String(other) === this.value;
  }

  static isValid(value: unknown): boolean {
    if (value instanceof PgObjectId) return /^[0-9a-fA-F]{24}$/.test(value.value);
    if (typeof value !== 'string') return false;
    return /^[0-9a-fA-F]{24}$/.test(value);
  }
}

export const Types = {
  ObjectId: PgObjectId,
};

const TABLE_NAME_MAP: Record<string, string> = {
  Admin: 'admins',
  AdminPassword: 'admin_passwords',
  Setting: 'settings',
  'Upload ': 'uploads',
  Upload: 'uploads',
  Client: 'clients',
  Lead: 'leads',
  Invoice: 'invoices',
  Payment: 'payments',
  PaymentMode: 'payment_modes',
  Taxes: 'taxes',
  Quote: 'quotes',
  SalesOrder: 'sales_orders',
  Product: 'products',
  ProductCategory: 'product_categories',
  InventoryStock: 'inventory_stocks',
  POS: 'pos',
  POSLoyalty: 'pos_loyalties',
  POSOrder: 'pos_orders',
  POSShift: 'pos_shifts',
  POSTable: 'pos_tables',
};

export function getTableName(modelName: string): string {
  if (TABLE_NAME_MAP[modelName]) return TABLE_NAME_MAP[modelName];
  const trimmed = modelName.trim();
  if (TABLE_NAME_MAP[trimmed]) return TABLE_NAME_MAP[trimmed];
  const snake = trimmed
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toLowerCase();
  return snake.endsWith('s') ? snake : `${snake}s`;
}

const VALID_IDENT = /^[a-zA-Z0-9_]+$/;

function assertSafeIdentifier(part: string): string {
  if (!VALID_IDENT.test(part)) {
    throw new Error(`Invalid field path segment: ${part}`);
  }
  return part;
}

function isPlainObject(val: unknown): val is Record<string, any> {
  return (
    val !== null &&
    typeof val === 'object' &&
    !Array.isArray(val) &&
    !(val instanceof Date) &&
    !(val instanceof RegExp) &&
    !(val instanceof PgObjectId) &&
    !(val instanceof PgSchema)
  );
}

const LEAF_OPTION_KEYS = new Set([
  'type',
  'default',
  'required',
  'enum',
  'min',
  'max',
  'trim',
  'lowercase',
  'uppercase',
  'ref',
  'autopopulate',
  'index',
  'unique',
]);

function isLeafDescriptor(obj: Record<string, any>): boolean {
  if ('type' in obj) {
    // Disambiguate `{ type: String }` vs `{ type: { type: String, enum: ... } }` (e.g. POS.type)
    const t = obj.type;
    if (!isPlainObject(t) || Object.keys(t).length === 0) {
      return true;
    }
    return false;
  }
  const keys = Object.keys(obj);
  return keys.length > 0 && keys.every((k) => LEAF_OPTION_KEYS.has(k));
}

function normalizeFieldSpec(raw: unknown): FieldSpec {
  if (raw === String || raw === Number || raw === Boolean || raw === Date || raw === Array) {
    return { type: raw, _isArray: raw === Array };
  }
  if (raw === ObjectIdMarker) {
    return { type: ObjectIdMarker, _isObjectId: true };
  }
  if (raw === MixedMarker) {
    return { type: MixedMarker, _isMixed: true };
  }
  if (raw instanceof PgSchema) {
    return { _isSchema: true, _subSchema: raw };
  }
  if (Array.isArray(raw)) {
    const itemRaw = raw[0];
    if (itemRaw === undefined) {
      return { type: Array, _isArray: true };
    }
    if (itemRaw instanceof PgSchema) {
      return { type: Array, _isArray: true, _itemSpec: { _isSchema: true, _subSchema: itemRaw } };
    }
    if (isPlainObject(itemRaw) && !isLeafDescriptor(itemRaw)) {
      const sub = new PgSchema(itemRaw);
      return { type: Array, _isArray: true, _itemSpec: { _isSchema: true, _subSchema: sub } };
    }
    return { type: Array, _isArray: true, _itemSpec: normalizeFieldSpec(itemRaw) };
  }
  if (isPlainObject(raw)) {
    if (isLeafDescriptor(raw)) {
      const spec: FieldSpec = { ...raw };
      if (Array.isArray(raw.type)) {
        const inner = normalizeFieldSpec(raw.type);
        spec._isArray = true;
        spec._itemSpec = inner._itemSpec;
      } else if (raw.type === ObjectIdMarker) {
        spec._isObjectId = true;
      } else if (raw.type === MixedMarker) {
        spec._isMixed = true;
      } else if (raw.type === Array) {
        spec._isArray = true;
      }
      return spec;
    }
    const nested: Record<string, FieldSpec> = {};
    for (const [k, v] of Object.entries(raw)) {
      nested[k] = normalizeFieldSpec(v);
    }
    return { _nested: nested };
  }
  return {};
}

export class PgSchema {
  static Types = {
    ObjectId: ObjectIdMarker,
    Mixed: MixedMarker,
    String,
    Number,
    Boolean,
    Date,
    Array,
  };
  static ObjectId = ObjectIdMarker;

  public readonly paths: Record<string, FieldSpec> = {};
  public readonly tree: Record<string, FieldSpec> = {};
  public readonly methods: Record<string, (...args: any[]) => any> = {};
  public readonly virtuals: Record<string, (this: any) => any> = {};
  public readonly options: Record<string, any>;
  public readonly indexes: Array<Record<string, any>> = [];
  public readonly autopopulatePaths: Array<{ path: string; ref: string }> = [];
  public toJSONOptions: Record<string, any> = {};
  public toObjectOptions: Record<string, any> = {};

  constructor(definition: Record<string, any>, options: Record<string, any> = {}) {
    this.options = options;
    if (options._id !== false) {
      this.paths._id = { type: ObjectIdMarker, _isObjectId: true };
    }
    for (const [key, raw] of Object.entries(definition || {})) {
      const spec = normalizeFieldSpec(raw);
      this.tree[key] = spec;
      this.registerPaths(key, spec);
    }
  }

  private registerPaths(prefix: string, spec: FieldSpec) {
    if (spec._nested) {
      for (const [childKey, childSpec] of Object.entries(spec._nested)) {
        this.registerPaths(`${prefix}.${childKey}`, childSpec);
      }
      return;
    }
    this.paths[prefix] = spec;
    if (spec.ref && spec.autopopulate) {
      this.autopopulatePaths.push({ path: prefix, ref: spec.ref });
    }
    if (spec._isArray && spec._itemSpec?._subSchema) {
      for (const ap of spec._itemSpec._subSchema.autopopulatePaths) {
        this.autopopulatePaths.push({ path: `${prefix}.${ap.path}`, ref: ap.ref });
      }
    }
  }

  getPathSpec(fieldPath: string): FieldSpec | undefined {
    if (this.paths[fieldPath]) return this.paths[fieldPath];
    const parts = fieldPath.split('.');
    let node: Record<string, FieldSpec> | undefined = this.tree;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (!node || !node[part]) return undefined;
      const spec: FieldSpec = node[part];
      if (i === parts.length - 1) return spec;
      if (spec._nested) {
        node = spec._nested;
      } else if (spec._isArray && spec._itemSpec?._subSchema) {
        node = spec._itemSpec._subSchema.tree;
      } else if (spec._subSchema) {
        node = spec._subSchema.tree;
      } else {
        return undefined;
      }
    }
    return undefined;
  }

  plugin(_pluginFn: unknown): this {
    return this;
  }

  index(fields: Record<string, any>, options?: Record<string, any>): this {
    this.indexes.push({ fields, options });
    return this;
  }

  virtual(name: string) {
    return {
      get: (fn: (this: any) => any) => {
        this.virtuals[name] = fn;
      },
    };
  }

  set(key: string, value: Record<string, any>): this {
    if (key === 'toJSON') this.toJSONOptions = { ...this.toJSONOptions, ...value };
    if (key === 'toObject') this.toObjectOptions = { ...this.toObjectOptions, ...value };
    return this;
  }
}

export const Schema = PgSchema;
export const SchemaTypes = PgSchema.Types;

function cloneDefaultValue(def: unknown): unknown {
  if (typeof def === 'function') {
    const res = def();
    if (def === Date.now && typeof res === 'number') {
      return new Date(res);
    }
    return res;
  }
  if (Array.isArray(def)) return def.map((item) => (isPlainObject(item) ? { ...item } : item));
  if (isPlainObject(def)) return { ...def };
  return def;
}

function attachSubdocArrayHelpers(arr: any[], itemSpec?: FieldSpec): any[] {
  if (itemSpec?._subSchema && itemSpec._subSchema.options._id !== false) {
    Object.defineProperty(arr, 'id', {
      enumerable: false,
      configurable: true,
      writable: true,
      value: function (targetId: unknown) {
        if (targetId === undefined || targetId === null) return null;
        return this.find((item: any) => item && String(item._id) === String(targetId)) || null;
      },
    });
  }
  return arr;
}

function coerceLeafValue(val: unknown, spec: FieldSpec, forDb = false): unknown {
  if (val === undefined) return undefined;
  if (val === null) return null;

  if (spec._isMixed) {
    return val;
  }

  if (spec._isObjectId) {
    if (val instanceof PgObjectId) return val.toString();
    if (isPlainObject(val) && '_id' in val) {
      if (forDb) return val._id != null ? String(val._id) : undefined;
      return val; // preserve populated object unless serializing for DB
    }
    if (val === '') return undefined;
    return String(val);
  }

  if (spec.type === String) {
    let s = String(val);
    if (spec.trim) s = s.trim();
    if (spec.lowercase) s = s.toLowerCase();
    if (spec.uppercase) s = s.toUpperCase();
    return s;
  }

  if (spec.type === Number) {
    if (typeof val === 'number') return val;
    if (val === '') return undefined;
    const n = Number(val);
    return Number.isNaN(n) ? val : n;
  }

  if (spec.type === Boolean) {
    if (typeof val === 'boolean') return val;
    if (val === 'true' || val === '1' || val === 1) return true;
    if (val === 'false' || val === '0' || val === 0) return false;
    return Boolean(val);
  }

  if (spec.type === Date) {
    if (val instanceof Date) return forDb ? val.toISOString() : val;
    if (typeof val === 'number' || typeof val === 'string') {
      const d = new Date(val);
      return Number.isNaN(d.getTime()) ? val : forDb ? d.toISOString() : d;
    }
    return val;
  }

  return val;
}

function hydrateObjectByTree(
  source: Record<string, any>,
  tree: Record<string, FieldSpec>,
  applyDefaults: boolean,
  forDb: boolean
): Record<string, any> {
  const out: Record<string, any> = {};

  for (const [key, spec] of Object.entries(tree)) {
    const rawVal = source[key];

    if (spec._nested) {
      const nestedSource = isPlainObject(rawVal) ? rawVal : {};
      const hydrated = hydrateObjectByTree(nestedSource, spec._nested, applyDefaults, forDb);
      if (rawVal !== undefined || applyDefaults) {
        // Check if any nested key was populated
        const hasValues = Object.values(hydrated).some((v) => v !== undefined);
        if (hasValues || rawVal !== undefined) {
          out[key] = hydrated;
        }
      }
      continue;
    }

    if (spec._isArray) {
      let arrVal: any[] | undefined;
      if (Array.isArray(rawVal)) {
        arrVal = rawVal;
      } else if (rawVal === undefined && applyDefaults && 'default' in spec) {
        const def = cloneDefaultValue(spec.default);
        if (Array.isArray(def)) arrVal = def;
      }

      if (arrVal !== undefined) {
        const itemSpec = spec._itemSpec;
        const mapped = arrVal.map((item) => {
          if (itemSpec?._subSchema) {
            const subSchema = itemSpec._subSchema;
            const itemObj = isPlainObject(item) ? item : {};
            const subHydrated = hydrateObjectByTree(itemObj, subSchema.tree, applyDefaults, forDb);
            if (subSchema.options._id !== false) {
              subHydrated._id = itemObj._id ? String(itemObj._id) : new PgObjectId().toString();
            }
            if (!forDb) {
              attachIdGetter(subHydrated);
              attachToObject(subHydrated);
            }
            return subHydrated;
          }
          if (itemSpec) {
            return coerceLeafValue(item, itemSpec, forDb);
          }
          return item;
        });
        out[key] = forDb ? mapped : attachSubdocArrayHelpers(mapped, itemSpec);
      }
      continue;
    }

    let val = rawVal;
    if (val === undefined && applyDefaults && 'default' in spec) {
      val = cloneDefaultValue(spec.default);
    }
    if (val !== undefined) {
      out[key] = coerceLeafValue(val, spec, forDb);
    }
  }

  return out;
}

function attachIdGetter(target: Record<string, any>) {
  if (!Object.getOwnPropertyDescriptor(target, 'id')) {
    Object.defineProperty(target, 'id', {
      enumerable: false,
      configurable: true,
      get() {
        return this._id !== undefined && this._id !== null ? String(this._id) : undefined;
      },
    });
  }
}

function toPlainValue(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return val;
  if (val instanceof PgObjectId) return val.toString();
  if (Array.isArray(val)) return val.map((item) => toPlainValue(item));
  if (typeof val === 'object') {
    if (typeof (val as any).toObject === 'function') {
      return (val as any).toObject();
    }
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      obj[k] = toPlainValue(v);
    }
    return obj;
  }
  return val;
}

function attachToObject(target: Record<string, any>, schema?: PgSchema) {
  Object.defineProperty(target, 'toObject', {
    enumerable: false,
    configurable: true,
    value: function () {
      const plain: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(this)) {
        plain[k] = toPlainValue(v);
      }
      if (schema) {
        for (const [vName, getter] of Object.entries(schema.virtuals)) {
          if (!(vName in plain)) {
            plain[vName] = getter.call(this);
          }
        }
      }
      return plain;
    },
  });
  Object.defineProperty(target, 'toJSON', {
    enumerable: false,
    configurable: true,
    value: function () {
      return this.toObject();
    },
  });
}

function validateAgainstTree(
  doc: Record<string, any>,
  tree: Record<string, FieldSpec>,
  rootDoc: Record<string, any>,
  prefix = ''
): string[] {
  const errors: string[] = [];

  for (const [key, spec] of Object.entries(tree)) {
    const pathName = prefix ? `${prefix}.${key}` : key;
    const val = doc ? doc[key] : undefined;

    if (spec._nested) {
      if (val && isPlainObject(val)) {
        errors.push(...validateAgainstTree(val, spec._nested, rootDoc, pathName));
      }
      continue;
    }

    if (spec.required) {
      const isReq =
        typeof spec.required === 'function'
          ? Boolean(spec.required.call(rootDoc))
          : Array.isArray(spec.required)
          ? Boolean(spec.required[0])
          : Boolean(spec.required);
      if (isReq) {
        const missing =
          val === undefined ||
          val === null ||
          (spec.type === String && typeof val === 'string' && val.trim() === '');
        if (missing) {
          const customMsg = Array.isArray(spec.required) ? spec.required[1] : undefined;
          errors.push(customMsg || `Path \`${pathName}\` is required.`);
          continue;
        }
      }
    }

    if (val !== undefined && val !== null) {
      if (spec.enum && Array.isArray(spec.enum) && !spec.enum.includes(val)) {
        errors.push(`\`${String(val)}\` is not a valid enum value for path \`${pathName}\`.`);
      }

      if (spec.min !== undefined) {
        const minVal = Array.isArray(spec.min) ? spec.min[0] : spec.min;
        if (typeof val === 'number' && val < minVal) {
          errors.push(`Path \`${pathName}\` (${val}) is less than minimum allowed value (${minVal}).`);
        }
      }

      if (spec._isArray && Array.isArray(val) && spec._itemSpec?._subSchema) {
        const subTree = spec._itemSpec._subSchema.tree;
        val.forEach((item, idx) => {
          if (isPlainObject(item)) {
            errors.push(...validateAgainstTree(item, subTree, rootDoc, `${pathName}.${idx}`));
          }
        });
      }
    }
  }

  return errors;
}

function makeValidationError(messages: string[]): Error {
  const err = new Error(messages.join(' '));
  err.name = 'ValidationError';
  return err;
}

function buildSqlExpression(
  fieldPath: string,
  spec: FieldSpec | undefined
): { textExpr: string; jsonbExpr: string; colType: 'id' | 'removed' | 'created' | 'updated' | 'jsonb' } {
  if (fieldPath === '_id') return { textExpr: '_id', jsonbExpr: '_id', colType: 'id' };
  if (fieldPath === 'removed') return { textExpr: 'removed', jsonbExpr: 'removed', colType: 'removed' };
  if (fieldPath === 'created') return { textExpr: 'created', jsonbExpr: 'created', colType: 'created' };
  if (fieldPath === 'updated') return { textExpr: 'updated', jsonbExpr: 'updated', colType: 'updated' };

  const parts = fieldPath.split('.').map(assertSafeIdentifier);
  if (parts.length === 1) {
    const k = parts[0];
    return {
      textExpr: `(data->>'${k}')`,
      jsonbExpr: `(data->'${k}')`,
      colType: 'jsonb',
    };
  }
  const pgPath = `{${parts.join(',')}}`;
  return {
    textExpr: `(data #>> '${pgPath}')`,
    jsonbExpr: `(data #> '${pgPath}')`,
    colType: 'jsonb',
  };
}

function normalizeQueryValue(val: unknown, spec?: FieldSpec): unknown {
  if (val instanceof PgObjectId) return val.toString();
  if (isPlainObject(val) && '_id' in val && Object.keys(val).length === 1) {
    return String(val._id);
  }
  if (spec?.type === String && typeof val === 'string') {
    let s = val;
    if (spec.trim) s = s.trim();
    if (spec.lowercase) s = s.toLowerCase();
    if (spec.uppercase) s = s.toUpperCase();
    return s;
  }
  if (spec?.type === Boolean && typeof val === 'string') {
    if (val === 'true') return true;
    if (val === 'false') return false;
  }
  if (spec?.type === Number && typeof val === 'string' && val !== '') {
    const n = Number(val);
    if (!Number.isNaN(n)) return n;
  }
  if (spec?.type === Date && !(val instanceof Date) && (typeof val === 'string' || typeof val === 'number')) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return val;
}

function compileWhere(schema: PgSchema, filter: Record<string, any>, params: any[]): string {
  if (!filter || Object.keys(filter).length === 0) {
    return 'TRUE';
  }

  const clauses: string[] = [];

  for (const [key, rawValue] of Object.entries(filter)) {
    if (rawValue === undefined) continue;

    if (key === '$or' && Array.isArray(rawValue)) {
      if (rawValue.length === 0) {
        clauses.push('FALSE');
      } else {
        const sub = rawValue.map((part) => `(${compileWhere(schema, part, params)})`);
        clauses.push(`(${sub.join(' OR ')})`);
      }
      continue;
    }

    if (key === '$and' && Array.isArray(rawValue)) {
      if (rawValue.length === 0) continue;
      const sub = rawValue.map((part) => `(${compileWhere(schema, part, params)})`);
      clauses.push(`(${sub.join(' AND ')})`);
      continue;
    }

    const spec = schema.getPathSpec(key);
    const { textExpr, jsonbExpr, colType } = buildSqlExpression(key, spec);

    // Direct RegExp
    if (rawValue instanceof RegExp) {
      params.push(rawValue.source);
      const op = rawValue.flags.includes('i') ? '~*' : '~';
      clauses.push(`COALESCE(${textExpr}, '') ${op} $${params.length}`);
      continue;
    }

    // Operator object
    if (isPlainObject(rawValue) && Object.keys(rawValue).some((k) => k.startsWith('$'))) {
      if ('$regex' in rawValue) {
        const regexVal = rawValue.$regex;
        const pattern = regexVal instanceof RegExp ? regexVal.source : String(regexVal ?? '');
        const caseInsensitive =
          (regexVal instanceof RegExp && regexVal.flags.includes('i')) ||
          String(rawValue.$options || '').includes('i');
        params.push(pattern);
        clauses.push(`COALESCE(${textExpr}, '') ${caseInsensitive ? '~*' : '~'} $${params.length}`);
      }

      if ('$ne' in rawValue) {
        const neVal = normalizeQueryValue(rawValue.$ne, spec);
        if (neVal === null || neVal === undefined) {
          if (colType === 'jsonb') {
            clauses.push(`(${jsonbExpr} IS NOT NULL AND jsonb_typeof(${jsonbExpr}) <> 'null')`);
          } else {
            clauses.push(`${textExpr} IS NOT NULL`);
          }
        } else if (colType === 'removed' || spec?.type === Boolean) {
          params.push(Boolean(neVal));
          clauses.push(`${textExpr}${colType === 'jsonb' ? '::boolean' : ''} IS DISTINCT FROM $${params.length}::boolean`);
        } else if (colType === 'created' || colType === 'updated' || spec?.type === Date) {
          params.push(neVal instanceof Date ? neVal.toISOString() : String(neVal));
          clauses.push(`${textExpr}${colType === 'jsonb' ? '::timestamptz' : ''} IS DISTINCT FROM $${params.length}::timestamptz`);
        } else if (spec?.type === Number) {
          params.push(Number(neVal));
          clauses.push(`(${textExpr})::numeric IS DISTINCT FROM $${params.length}::numeric`);
        } else {
          params.push(String(neVal));
          clauses.push(`${textExpr} IS DISTINCT FROM $${params.length}`);
        }
      }

      if ('$in' in rawValue && Array.isArray(rawValue.$in)) {
        const arr = rawValue.$in.map((v: unknown) => normalizeQueryValue(v, spec));
        if (arr.length === 0) {
          clauses.push('FALSE');
        } else if (spec?.type === Number) {
          params.push(arr.map(Number));
          clauses.push(`(${textExpr})::numeric = ANY($${params.length}::numeric[])`);
        } else {
          params.push(arr.map(String));
          clauses.push(`${textExpr} = ANY($${params.length}::text[])`);
        }
      }

      if ('$nin' in rawValue && Array.isArray(rawValue.$nin)) {
        const arr = rawValue.$nin.map((v: unknown) => normalizeQueryValue(v, spec));
        if (arr.length === 0) {
          clauses.push('TRUE');
        } else if (spec?.type === Number) {
          params.push(arr.map(Number));
          clauses.push(`((${textExpr}) IS NULL OR NOT ((${textExpr})::numeric = ANY($${params.length}::numeric[])))`);
        } else {
          params.push(arr.map(String));
          clauses.push(`(${textExpr} IS NULL OR NOT (${textExpr} = ANY($${params.length}::text[])))`);
        }
      }

      for (const [opKey, sqlOp] of [
        ['$gt', '>'],
        ['$gte', '>='],
        ['$lt', '<'],
        ['$lte', '<='],
      ] as const) {
        if (opKey in rawValue) {
          const v = normalizeQueryValue(rawValue[opKey], spec);
          if (colType === 'created' || colType === 'updated' || spec?.type === Date || v instanceof Date) {
            params.push(v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
            const lhs = colType === 'jsonb' ? `(${textExpr})::timestamptz` : textExpr;
            clauses.push(`${lhs} ${sqlOp} $${params.length}::timestamptz`);
          } else if (spec?.type === Number || typeof v === 'number') {
            params.push(Number(v));
            clauses.push(`(${textExpr})::numeric ${sqlOp} $${params.length}::numeric`);
          } else {
            params.push(String(v));
            clauses.push(`${textExpr} ${sqlOp} $${params.length}`);
          }
        }
      }

      continue;
    }

    // Direct equality
    const eqVal = normalizeQueryValue(rawValue, spec);

    if (eqVal === null) {
      if (colType === 'jsonb') {
        clauses.push(`(${jsonbExpr} IS NULL OR jsonb_typeof(${jsonbExpr}) = 'null')`);
      } else {
        clauses.push(`${textExpr} IS NULL`);
      }
      continue;
    }

    if (colType === 'removed') {
      params.push(Boolean(eqVal));
      clauses.push(`removed = $${params.length}::boolean`);
    } else if (colType === 'created' || colType === 'updated') {
      params.push(eqVal instanceof Date ? eqVal.toISOString() : new Date(String(eqVal)).toISOString());
      clauses.push(`${colType} = $${params.length}::timestamptz`);
    } else if (colType === 'id') {
      params.push(String(eqVal));
      clauses.push(`_id = $${params.length}::text`);
    } else if (spec?._isMixed) {
      params.push(JSON.stringify(eqVal));
      clauses.push(`${jsonbExpr} = $${params.length}::jsonb`);
    } else if (spec?.type === Boolean) {
      params.push(Boolean(eqVal));
      clauses.push(`(${textExpr})::boolean = $${params.length}::boolean`);
    } else if (spec?.type === Number) {
      params.push(Number(eqVal));
      clauses.push(`(${textExpr})::numeric = $${params.length}::numeric`);
    } else if (spec?.type === Date) {
      params.push(eqVal instanceof Date ? eqVal.toISOString() : new Date(String(eqVal)).toISOString());
      clauses.push(`(${textExpr})::timestamptz = $${params.length}::timestamptz`);
    } else if (spec?._isArray) {
      params.push(JSON.stringify([String(eqVal)]));
      clauses.push(`${jsonbExpr} @> $${params.length}::jsonb`);
    } else {
      params.push(String(eqVal));
      clauses.push(`${textExpr} = $${params.length}::text`);
    }
  }

  return clauses.length > 0 ? clauses.join(' AND ') : 'TRUE';
}

function compileOrderBy(schema: PgSchema, sortSpec?: Record<string, SortDirection>): string {
  if (!sortSpec || Object.keys(sortSpec).length === 0) return '';
  const parts: string[] = [];

  for (const [field, dirRaw] of Object.entries(sortSpec)) {
    const dirStr = String(dirRaw).toLowerCase();
    const dir = dirRaw === -1 || dirStr === '-1' || dirStr === 'desc' || dirStr === 'descending' ? 'DESC' : 'ASC';

    if (field === '_id' || field === 'removed' || field === 'created' || field === 'updated') {
      parts.push(`${field} ${dir}`);
      continue;
    }

    const spec = schema.getPathSpec(field);
    const { textExpr } = buildSqlExpression(field, spec);

    if (spec?.type === Number) {
      parts.push(`(${textExpr})::numeric ${dir} NULLS LAST`);
    } else if (spec?.type === Date) {
      parts.push(`(${textExpr})::timestamptz ${dir} NULLS LAST`);
    } else if (spec?.type === Boolean) {
      parts.push(`(${textExpr})::boolean ${dir} NULLS LAST`);
    } else {
      parts.push(`${textExpr} ${dir} NULLS LAST`);
    }
  }

  return parts.length > 0 ? `ORDER BY ${parts.join(', ')}` : '';
}

function applySelectProjection(obj: Record<string, any>, selectSpec?: string | Record<string, number>) {
  if (!selectSpec) return obj;
  let fields: string[] = [];
  let exclude = false;

  if (typeof selectSpec === 'string') {
    const tokens = selectSpec.trim().split(/\s+/).filter(Boolean);
    exclude = tokens.some((t) => t.startsWith('-'));
    fields = tokens.map((t) => t.replace(/^[+-]/, ''));
  } else {
    for (const [k, v] of Object.entries(selectSpec)) {
      if (v === 0) exclude = true;
      fields.push(k);
    }
  }

  if (fields.length === 0) return obj;

  if (exclude) {
    const excluded = new Set(fields);
    const copy: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (!excluded.has(k)) copy[k] = v;
    }
    attachIdGetter(copy);
    return copy;
  }

  const included = new Set(['_id', ...fields]);
  const copy: Record<string, any> = {};
  for (const k of included) {
    if (k in obj) copy[k] = obj[k];
  }
  attachIdGetter(copy);
  return copy;
}

interface PopulateSpec {
  path: string;
  select?: string;
}

const models: Record<string, any> = {};
const modelSchemas: Record<string, PgSchema> = {};

const ensuredPoolTables = new WeakMap<Pool, Set<string>>();

async function ensureTable(executor: Pool | PoolClient, tableName: string, modelName?: string): Promise<void> {
  assertSafeIdentifier(tableName);
  await executor.query(`
    CREATE TABLE IF NOT EXISTS "${tableName}" (
      _id TEXT PRIMARY KEY,
      removed BOOLEAN NOT NULL DEFAULT FALSE,
      created TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      data JSONB NOT NULL DEFAULT '{}'::jsonb
    );
    CREATE INDEX IF NOT EXISTS "idx_${tableName}_removed" ON "${tableName}" (removed);
    CREATE INDEX IF NOT EXISTS "idx_${tableName}_created" ON "${tableName}" (created DESC);
    CREATE INDEX IF NOT EXISTS "idx_${tableName}_data_gin" ON "${tableName}" USING GIN (data);
  `);

  if (modelName === 'AdminPassword' || tableName === 'admin_passwords') {
    await executor.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_admin_passwords_user" ON "admin_passwords" ((data->>'user'));`
    );
  } else if (modelName === 'Setting' || tableName === 'settings') {
    await executor.query(
      `CREATE INDEX IF NOT EXISTS "idx_settings_key" ON "settings" ((data->>'settingKey'));`
    );
  } else if (modelName === 'Admin' || tableName === 'admins') {
    await executor.query(
      `CREATE INDEX IF NOT EXISTS "idx_admins_email" ON "admins" ((data->>'email'));`
    );
  } else if (modelName === 'Product' || tableName === 'products') {
    await executor.query(
      `CREATE INDEX IF NOT EXISTS "idx_products_sku" ON "products" ((data->>'sku'));`
    );
  } else if (modelName === 'InventoryStock' || tableName === 'inventory_stocks') {
    await executor.query(`
      CREATE INDEX IF NOT EXISTS "idx_inventory_stocks_product" ON "inventory_stocks" ((data->>'product'), created DESC);
      CREATE INDEX IF NOT EXISTS "idx_inventory_stocks_ref" ON "inventory_stocks" ((data->>'referenceModel'), (data->>'reference'));
    `);
  } else if (
    tableName === 'pos_orders' ||
    tableName === 'pos_tables' ||
    tableName === 'pos_shifts' ||
    tableName === 'pos_loyalties'
  ) {
    await executor.query(
      `CREATE INDEX IF NOT EXISTS "idx_${tableName}_pos_id" ON "${tableName}" ((data->>'posId'));`
    );
  }
}

async function ensureAllTables(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS setup_lock (
      id TEXT PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  let set = ensuredPoolTables.get(pool);
  if (!set) {
    set = new Set<string>();
    ensuredPoolTables.set(pool, set);
  }

  for (const modelName of Object.keys(models)) {
    const tableName = getTableName(modelName);
    if (!set.has(tableName)) {
      await ensureTable(pool, tableName, modelName);
      set.add(tableName);
    }
  }
}

registerSchemaInitializer(ensureAllTables);

async function getExecutorAndEnsure(
  modelName: string,
  tableName: string,
  session?: PoolClient | null
): Promise<Pool | PoolClient> {
  if (session) return session;
  const pool: Pool = getPool();
  let set = ensuredPoolTables.get(pool);
  if (!set) {
    set = new Set<string>();
    ensuredPoolTables.set(pool, set);
  }
  if (!set.has(tableName)) {
    await ensureTable(pool, tableName, modelName);
    set.add(tableName);
  }
  return pool;
}

function getNestedValue(obj: Record<string, any>, dotPath: string): unknown {
  const parts = dotPath.split('.');
  let curr: any = obj;
  for (const part of parts) {
    if (curr === null || curr === undefined) return undefined;
    curr = curr[part];
  }
  return curr;
}

function setNestedValue(obj: Record<string, any>, dotPath: string, value: unknown): void {
  const parts = dotPath.split('.');
  let curr: any = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (!isPlainObject(curr[part])) curr[part] = {};
    curr = curr[part];
  }
  const last = parts[parts.length - 1];
  if (value === undefined) {
    delete curr[last];
  } else {
    curr[last] = value;
  }
}

async function applyPopulates(
  docs: any[],
  schema: PgSchema,
  explicitPopulates: PopulateSpec[],
  session?: PoolClient | null,
  lean = false
): Promise<void> {
  if (docs.length === 0) return;

  const merged = new Map<string, PopulateSpec>();
  for (const ap of schema.autopopulatePaths) {
    merged.set(ap.path, { path: ap.path });
  }
  for (const ep of explicitPopulates) {
    merged.set(ep.path, ep);
  }

  for (const { path: popPath, select } of merged.values()) {
    const spec = schema.getPathSpec(popPath);
    const refModelName = spec?.ref || spec?._itemSpec?.ref;
    if (!refModelName || !models[refModelName]) continue;

    const RefModel = models[refModelName];
    const parts = popPath.split('.');

    // Collect referenced IDs (supports top-level, nested, and array-of-subdocs like `items.product`)
    const ids = new Set<string>();
    const collectFrom = (node: any, idx: number) => {
      if (!node || idx >= parts.length) return;
      const key = parts[idx];
      const val = node[key];
      if (val === undefined || val === null) return;
      if (idx === parts.length - 1) {
        if (Array.isArray(val)) {
          val.forEach((v) => {
            if (typeof v === 'string') ids.add(v);
            else if (v && typeof v === 'object' && v._id) ids.add(String(v._id));
          });
        } else if (typeof val === 'string') {
          ids.add(val);
        } else if (val instanceof PgObjectId) {
          ids.add(val.toString());
        } else if (typeof val === 'object' && val._id) {
          ids.add(String(val._id));
        }
        return;
      }
      if (Array.isArray(val)) {
        val.forEach((item) => collectFrom(item, idx + 1));
      } else if (typeof val === 'object') {
        collectFrom(val, idx + 1);
      }
    };

    for (const doc of docs) {
      collectFrom(doc, 0);
    }

    if (ids.size === 0) continue;

    let query = RefModel.find({ _id: { $in: [...ids] } });
    if (session) query = query.session(session);
    if (lean) query = query.lean();
    // Avoid infinite recursion if mutual refs existed; only select or hydrate direct docs
    const fetchedDocs = await query.exec();
    const byId = new Map<string, any>();
    for (const refDoc of fetchedDocs) {
      const projected = select ? applySelectProjection(refDoc, select) : refDoc;
      byId.set(String(refDoc._id), projected);
    }

    const assignInto = (node: any, idx: number) => {
      if (!node || idx >= parts.length) return;
      const key = parts[idx];
      const val = node[key];
      if (val === undefined || val === null) return;
      if (idx === parts.length - 1) {
        if (Array.isArray(val)) {
          node[key] = val.map((v) => {
            const idStr = typeof v === 'string' ? v : v && typeof v === 'object' && v._id ? String(v._id) : null;
            return idStr && byId.has(idStr) ? byId.get(idStr) : v;
          });
        } else {
          const idStr =
            typeof val === 'string'
              ? val
              : val instanceof PgObjectId
              ? val.toString()
              : val && typeof val === 'object' && val._id
              ? String(val._id)
              : null;
          if (idStr && byId.has(idStr)) {
            node[key] = byId.get(idStr);
          }
        }
        return;
      }
      if (Array.isArray(val)) {
        val.forEach((item) => assignInto(item, idx + 1));
      } else if (typeof val === 'object') {
        assignInto(val, idx + 1);
      }
    };

    for (const doc of docs) {
      assignInto(doc, 0);
    }
  }
}

class PgQuery<T = any> {
  private readonly modelClass: any;
  private readonly mode: 'find' | 'findOne' | 'countDocuments';
  private filter: Record<string, any>;
  private activeWhereField: string | null = null;
  private sortSpec?: Record<string, SortDirection>;
  private skipCount?: number;
  private limitCount?: number;
  private selectSpec?: string | Record<string, number>;
  private populateSpecs: PopulateSpec[] = [];
  private isLean = false;
  private sessionClient: PoolClient | null = null;

  constructor(modelClass: any, mode: 'find' | 'findOne' | 'countDocuments', filter: Record<string, any> = {}) {
    this.modelClass = modelClass;
    this.mode = mode;
    this.filter = { ...filter };
  }

  where(fieldOrObj: string | Record<string, any>, value?: unknown): this {
    if (typeof fieldOrObj === 'string') {
      if (value !== undefined) {
        this.filter[fieldOrObj] = value;
      } else {
        this.activeWhereField = fieldOrObj;
      }
    } else if (isPlainObject(fieldOrObj)) {
      Object.assign(this.filter, fieldOrObj);
    }
    return this;
  }

  equals(value: unknown): this {
    if (this.activeWhereField) {
      this.filter[this.activeWhereField] = value;
      this.activeWhereField = null;
    }
    return this;
  }

  sort(sortObj: Record<string, SortDirection>): this {
    this.sortSpec = { ...(this.sortSpec || {}), ...sortObj };
    return this;
  }

  skip(n: number): this {
    this.skipCount = Math.max(0, Number(n) || 0);
    return this;
  }

  limit(n: number): this {
    this.limitCount = Math.max(0, Number(n) || 0);
    return this;
  }

  select(spec: string | Record<string, number>): this {
    this.selectSpec = spec;
    return this;
  }

  populate(path?: string | { path: string; select?: string }, select?: string): this {
    if (!path) return this; // autopopulate already runs by default when schema defines it
    if (typeof path === 'string') {
      this.populateSpecs.push({ path, select });
    } else if (path && typeof path === 'object' && path.path) {
      this.populateSpecs.push({ path: path.path, select: path.select });
    }
    return this;
  }

  lean(): this {
    this.isLean = true;
    return this;
  }

  session(client: PoolClient | null): this {
    this.sessionClient = client;
    return this;
  }

  async exec(): Promise<any> {
    const schema: PgSchema = this.modelClass.schema;
    const tableName: string = this.modelClass.tableName;
    const executor = await getExecutorAndEnsure(this.modelClass.modelName, tableName, this.sessionClient);

    const params: any[] = [];
    const whereSql = compileWhere(schema, this.filter, params);

    if (this.mode === 'countDocuments') {
      const sql = `SELECT COUNT(*)::int AS count FROM "${tableName}" WHERE ${whereSql}`;
      const res = await executor.query(sql, params);
      return Number(res.rows[0]?.count || 0);
    }

    const orderSql = compileOrderBy(schema, this.sortSpec);
    const limitVal = this.mode === 'findOne' ? 1 : this.limitCount;
    const limitSql = limitVal !== undefined ? `LIMIT ${Math.max(0, limitVal)}` : '';
    const offsetSql = this.skipCount ? `OFFSET ${Math.max(0, this.skipCount)}` : '';

    const sql = `SELECT _id, removed, created, updated, data FROM "${tableName}" WHERE ${whereSql} ${orderSql} ${limitSql} ${offsetSql}`;
    const res = await executor.query(sql, params);

    const docs = res.rows.map((row: any) => this.modelClass._fromRow(row, this.isLean));

    await applyPopulates(docs, schema, this.populateSpecs, this.sessionClient, this.isLean);

    const finalDocs = this.selectSpec ? docs.map((d: any) => applySelectProjection(d, this.selectSpec)) : docs;

    if (this.mode === 'findOne') {
      return finalDocs[0] || null;
    }
    return finalDocs;
  }

  then<TResult1 = T, TResult2 = never>(
    onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected);
  }

  catch<TResult = never>(
    onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null
  ): Promise<T | TResult> {
    return this.exec().catch(onrejected);
  }
}

function buildDocumentClass<T = any>(modelName: string, schema: PgSchema) {
  const tableName = getTableName(modelName);

  class PgDocument {
    [key: string]: any;

    static modelName = modelName;
    static tableName = tableName;
    static schema = schema;
    static collection = { name: tableName, collectionName: tableName };

    constructor(input: Record<string, any> = {}, _isNew = true) {
      const hydrated = hydrateObjectByTree(input || {}, schema.tree, _isNew, false);
      Object.assign(this, hydrated);

      if (schema.options._id !== false) {
        this._id = input && input._id ? String(input._id) : new PgObjectId().toString();
      }
      if ('removed' in schema.tree && this.removed === undefined) {
        this.removed = false;
      }
      if ('created' in schema.tree && this.created === undefined) {
        this.created = new Date();
      }
      if ('updated' in schema.tree && this.updated === undefined) {
        this.updated = new Date();
      }

      attachIdGetter(this);
      attachToObject(this, schema);

      // Attach virtual getters directly on document instance
      for (const [vName, getter] of Object.entries(schema.virtuals)) {
        Object.defineProperty(this, vName, {
          enumerable: false,
          configurable: true,
          get: () => getter.call(this),
        });
      }

      // Attach schema instance methods
      for (const [mName, fn] of Object.entries(schema.methods)) {
        Object.defineProperty(this, mName, {
          enumerable: false,
          configurable: true,
          writable: true,
          value: fn.bind(this),
        });
      }
    }

    validateSync(): Error | undefined {
      const errors = validateAgainstTree(this, schema.tree, this);
      return errors.length > 0 ? makeValidationError(errors) : undefined;
    }

    async save(options?: { session?: PoolClient | null }): Promise<this> {
      const validationError = this.validateSync();
      if (validationError) {
        throw validationError;
      }

      const rowPayload = PgDocument._toRowData(this);
      const executor = await getExecutorAndEnsure(modelName, tableName, options?.session);
      const sql = `
        INSERT INTO "${tableName}" (_id, removed, created, updated, data)
        VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5::jsonb)
        ON CONFLICT (_id) DO UPDATE
        SET removed = EXCLUDED.removed,
            created = EXCLUDED.created,
            updated = EXCLUDED.updated,
            data = EXCLUDED.data
        RETURNING _id, removed, created, updated, data
      `;
      const res = await executor.query(sql, [
        rowPayload._id,
        rowPayload.removed,
        rowPayload.created,
        rowPayload.updated,
        JSON.stringify(rowPayload.data),
      ]);

      const saved = PgDocument._fromRow(res.rows[0], false);
      await applyPopulates([saved], schema, [], options?.session ?? null, false);
      Object.assign(this, saved);
      return this;
    }

    static _toRowData(doc: Record<string, any>): {
      _id: string;
      removed: boolean;
      created: string;
      updated: string;
      data: Record<string, any>;
    } {
      const _id = doc._id ? String(doc._id) : new PgObjectId().toString();
      const removed = Boolean(doc.removed ?? false);
      const now = new Date();
      const createdDate = doc.created ? new Date(doc.created) : now;
      const updatedDate = doc.updated ? new Date(doc.updated) : now;

      const data = hydrateObjectByTree(doc, schema.tree, true, true);
      delete data._id;
      delete data.removed;
      delete data.created;
      delete data.updated;

      return {
        _id,
        removed,
        created: createdDate.toISOString(),
        updated: updatedDate.toISOString(),
        data,
      };
    }

    static _fromRow(row: any, lean = false): any {
      if (!row) return null;
      const rawObj: Record<string, any> = {
        ...(row.data || {}),
        _id: String(row._id),
        removed: Boolean(row.removed),
      };
      if ('created' in schema.tree || row.created) {
        rawObj.created = row.created ? new Date(row.created) : undefined;
      }
      if ('updated' in schema.tree || row.updated) {
        rawObj.updated = row.updated ? new Date(row.updated) : undefined;
      }

      if (lean) {
        const hydrated = hydrateObjectByTree(rawObj, schema.tree, false, false);
        hydrated._id = String(row._id);
        if ('removed' in schema.tree) hydrated.removed = Boolean(row.removed);
        if ('created' in schema.tree && row.created) hydrated.created = new Date(row.created);
        if ('updated' in schema.tree && row.updated) hydrated.updated = new Date(row.updated);
        attachIdGetter(hydrated);
        for (const [vName, getter] of Object.entries(schema.virtuals)) {
          hydrated[vName] = getter.call(hydrated);
        }
        return hydrated;
      }

      return new PgDocument(rawObj, false);
    }

    static find(filter: Record<string, any> = {}): PgQuery<T[]> {
      return new PgQuery<T[]>(PgDocument, 'find', filter);
    }

    static findOne(filter: Record<string, any> = {}): PgQuery<T | null> {
      return new PgQuery<T | null>(PgDocument, 'findOne', filter);
    }

    static countDocuments(filter: Record<string, any> = {}): PgQuery<number> {
      return new PgQuery<number>(PgDocument, 'countDocuments', filter);
    }

    static async create(docOrDocs: Record<string, any> | Array<Record<string, any>>, options?: { session?: PoolClient | null }): Promise<any> {
      if (Array.isArray(docOrDocs)) {
        return PgDocument.insertMany(docOrDocs, options);
      }
      const instance = new PgDocument(docOrDocs, true);
      return instance.save(options);
    }

    static async insertMany(
      docs: Array<Record<string, any>>,
      options?: { session?: PoolClient | null }
    ): Promise<any[]> {
      if (!Array.isArray(docs) || docs.length === 0) return [];

      const instances = docs.map((d) => new PgDocument(d, true));
      for (const inst of instances) {
        const err = inst.validateSync();
        if (err) throw err;
      }

      const executeInsert = async (client: PoolClient) => {
        const inserted: any[] = [];
        const valuesPlaceholders: string[] = [];
        const params: any[] = [];
        instances.forEach((inst, idx) => {
          const row = PgDocument._toRowData(inst);
          const base = idx * 5;
          valuesPlaceholders.push(
            `($${base + 1}, $${base + 2}, $${base + 3}::timestamptz, $${base + 4}::timestamptz, $${base + 5}::jsonb)`
          );
          params.push(row._id, row.removed, row.created, row.updated, JSON.stringify(row.data));
        });

        const sql = `
          INSERT INTO "${tableName}" (_id, removed, created, updated, data)
          VALUES ${valuesPlaceholders.join(', ')}
          RETURNING _id, removed, created, updated, data
        `;
        const res = await client.query(sql, params);
        for (const r of res.rows) {
          inserted.push(PgDocument._fromRow(r, false));
        }
        return inserted;
      };

      if (options?.session) {
        await ensureTable(options.session, tableName, modelName);
        return executeInsert(options.session);
      }

      await getExecutorAndEnsure(modelName, tableName, null);
      return withTransaction(executeInsert);
    }

    static findOneAndUpdate(
      filter: Record<string, any>,
      update: Record<string, any> | Array<Record<string, any>>,
      options: { new?: boolean; runValidators?: boolean; session?: PoolClient | null } = {}
    ) {
      const execFn = async () => {
        const runWithClient = async (client: PoolClient) => {
          const params: any[] = [];
          const whereSql = compileWhere(schema, filter || {}, params);
          const selectRes = await client.query(
            `SELECT _id, removed, created, updated, data FROM "${tableName}" WHERE ${whereSql} LIMIT 1 FOR UPDATE`,
            params
          );
          if (selectRes.rows.length === 0) return null;

          const existingRow = selectRes.rows[0];
          const prevDoc = PgDocument._fromRow(existingRow, false);
          const nextData: Record<string, any> = {
            ...(existingRow.data || {}),
            _id: String(existingRow._id),
            removed: Boolean(existingRow.removed),
            created: existingRow.created ? new Date(existingRow.created) : new Date(),
            updated: existingRow.updated ? new Date(existingRow.updated) : new Date(),
          };

          const applyOpMap = (opObj: Record<string, any>) => {
            const hasOperators = Object.keys(opObj).some((k) => k.startsWith('$'));
            if (!hasOperators) {
              for (const [k, v] of Object.entries(opObj)) {
                setNestedValue(nextData, k, v);
              }
              return;
            }
            if (opObj.$set && isPlainObject(opObj.$set)) {
              for (const [k, v] of Object.entries(opObj.$set)) {
                setNestedValue(nextData, k, v);
              }
            }
            if (opObj.$unset && isPlainObject(opObj.$unset)) {
              for (const k of Object.keys(opObj.$unset)) {
                setNestedValue(nextData, k, undefined);
              }
            }
            if (opObj.$inc && isPlainObject(opObj.$inc)) {
              for (const [k, delta] of Object.entries(opObj.$inc)) {
                const cur = Number(getNestedValue(nextData, k)) || 0;
                setNestedValue(nextData, k, cur + Number(delta));
              }
            }
            if (opObj.$push && isPlainObject(opObj.$push)) {
              for (const [k, item] of Object.entries(opObj.$push)) {
                const arr = Array.isArray(getNestedValue(nextData, k))
                  ? [...(getNestedValue(nextData, k) as any[])]
                  : [];
                if (isPlainObject(item) && Array.isArray(item.$each)) {
                  arr.push(...item.$each);
                } else {
                  arr.push(item);
                }
                setNestedValue(nextData, k, arr);
              }
            }
            if (opObj.$pull && isPlainObject(opObj.$pull)) {
              for (const [k, target] of Object.entries(opObj.$pull)) {
                const arr = Array.isArray(getNestedValue(nextData, k))
                  ? (getNestedValue(nextData, k) as any[])
                  : [];
                const filtered = arr.filter((el) => String(el) !== String(target));
                setNestedValue(nextData, k, filtered);
              }
            }
          };

          if (Array.isArray(update)) {
            for (const stage of update) {
              if (stage && typeof stage === 'object') applyOpMap(stage);
            }
          } else if (update && typeof update === 'object') {
            applyOpMap(update);
          }

          const candidate = new PgDocument(nextData, false);
          if (options.runValidators) {
            const err = candidate.validateSync();
            if (err) throw err;
          }

          const rowPayload = PgDocument._toRowData(candidate);
          const updateRes = await client.query(
            `UPDATE "${tableName}"
             SET removed = $2, created = $3::timestamptz, updated = $4::timestamptz, data = $5::jsonb
             WHERE _id = $1
             RETURNING _id, removed, created, updated, data`,
            [
              rowPayload._id,
              rowPayload.removed,
              rowPayload.created,
              rowPayload.updated,
              JSON.stringify(rowPayload.data),
            ]
          );

          const updatedDoc = PgDocument._fromRow(updateRes.rows[0], false);
          const chosen = options.new ? updatedDoc : prevDoc;
          await applyPopulates([chosen], schema, [], client, false);
          return chosen;
        };

        if (options.session) {
          await ensureTable(options.session, tableName, modelName);
          return runWithClient(options.session);
        }
        await getExecutorAndEnsure(modelName, tableName, null);
        return withTransaction(runWithClient);
      };

      const promise = execFn();
      return Object.assign(promise, { exec: () => promise });
    }

    static async updateMany(
      filter: Record<string, any> = {},
      update: Record<string, any> = {},
      options: { session?: PoolClient | null } = {}
    ): Promise<{ matchedCount: number; modifiedCount: number }> {
      const runWithClient = async (client: PoolClient) => {
        const params: any[] = [];
        const whereSql = compileWhere(schema, filter, params);
        const rowsRes = await client.query(
          `SELECT _id, removed, created, updated, data FROM "${tableName}" WHERE ${whereSql} FOR UPDATE`,
          params
        );
        let modified = 0;
        for (const row of rowsRes.rows) {
          const nextData: Record<string, any> = {
            ...(row.data || {}),
            _id: String(row._id),
            removed: Boolean(row.removed),
            created: row.created ? new Date(row.created) : new Date(),
            updated: new Date(),
          };
          const setSource = isPlainObject(update.$set) ? update.$set : update;
          for (const [k, v] of Object.entries(setSource)) {
            if (!k.startsWith('$')) setNestedValue(nextData, k, v);
          }
          const candidate = new PgDocument(nextData, false);
          const rowPayload = PgDocument._toRowData(candidate);
          await client.query(
            `UPDATE "${tableName}" SET removed = $2, updated = $3::timestamptz, data = $4::jsonb WHERE _id = $1`,
            [rowPayload._id, rowPayload.removed, rowPayload.updated, JSON.stringify(rowPayload.data)]
          );
          modified += 1;
        }
        return { matchedCount: rowsRes.rows.length, modifiedCount: modified };
      };

      if (options.session) {
        await ensureTable(options.session, tableName, modelName);
        return runWithClient(options.session);
      }
      await getExecutorAndEnsure(modelName, tableName, null);
      return withTransaction(runWithClient);
    }

    static async deleteOne(
      filter: Record<string, any> = {},
      options: { session?: PoolClient | null } = {}
    ): Promise<{ deletedCount: number }> {
      const executor = await getExecutorAndEnsure(modelName, tableName, options.session);
      const params: any[] = [];
      const whereSql = compileWhere(schema, filter, params);
      const sql = `
        DELETE FROM "${tableName}"
        WHERE _id IN (SELECT _id FROM "${tableName}" WHERE ${whereSql} LIMIT 1)
      `;
      const res = await executor.query(sql, params);
      return { deletedCount: res.rowCount || 0 };
    }

    static async deleteMany(
      filter: Record<string, any> = {},
      options: { session?: PoolClient | null } = {}
    ): Promise<{ deletedCount: number }> {
      const executor = await getExecutorAndEnsure(modelName, tableName, options.session);
      const params: any[] = [];
      const whereSql = compileWhere(schema, filter, params);
      const res = await executor.query(`DELETE FROM "${tableName}" WHERE ${whereSql}`, params);
      return { deletedCount: res.rowCount || 0 };
    }

    static async bulkWrite(
      ops: Array<{ updateOne?: { filter: Record<string, any>; update: Record<string, any> } }>,
      options: { session?: PoolClient | null } = {}
    ): Promise<{ nMatched: number; matchedCount: number; modifiedCount: number }> {
      const runWithClient = async (client: PoolClient) => {
        let matched = 0;
        let modified = 0;
        for (const op of ops) {
          if (op.updateOne) {
            const res = await PgDocument.findOneAndUpdate(op.updateOne.filter, op.updateOne.update, {
              new: true,
              session: client,
            });
            if (res) {
              matched += 1;
              modified += 1;
            }
          }
        }
        return { nMatched: matched, matchedCount: matched, modifiedCount: modified };
      };

      if (options.session) {
        await ensureTable(options.session, tableName, modelName);
        return runWithClient(options.session);
      }
      await getExecutorAndEnsure(modelName, tableName, null);
      return withTransaction(runWithClient);
    }

    static async init(): Promise<void> {
      const pool: Pool = getPool();
      await ensureTable(pool, tableName, modelName);
    }
  }

  return PgDocument;
}

export function model<T = any>(name: string, schema?: PgSchema): any {
  if (!schema) {
    if (!models[name]) {
      throw new Error(`Schema hasn't been registered for model "${name}".`);
    }
    return models[name];
  }
  modelSchemas[name] = schema;
  const ModelClass = buildDocumentClass<T>(name, schema);
  models[name] = ModelClass;
  return ModelClass;
}

export function modelNames(): string[] {
  return Object.keys(models);
}

module.exports = {
  Schema: PgSchema,
  SchemaTypes: PgSchema.Types,
  Types,
  PgObjectId,
  model,
  models,
  modelNames,
  getTableName,
  ensureAllTables,
  ensureTable,
  withTransaction,
};
