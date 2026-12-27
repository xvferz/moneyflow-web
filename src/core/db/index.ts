import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { CREATE_TABLES_SQL, SCHEMA_VERSION } from './schema';
import { DEFAULT_CATEGORIES, DEFAULT_WALLET_ID } from './seed';

export type DbParams = Array<string | number | null>;

export interface DbConnection {
  getAllAsync<T = Record<string, unknown>>(sql: string, params?: DbParams): Promise<T[]>;
  getFirstAsync<T = Record<string, unknown>>(sql: string, params?: DbParams): Promise<T | null>;
  runAsync(sql: string, params?: DbParams): Promise<{ changes: number }>;
  execAsync(sql: string): Promise<void>;
}

const IDB_NAME = 'moneyflow-web';
const IDB_STORE = 'files';
const IDB_KEY = 'moneyflow-web.db';

let sqlModule: SqlJsStatic | null = null;
let rawDb: Database | null = null;
let initPromise: Promise<DbConnection> | null = null;
let persistQueue: Promise<void> = Promise.resolve();
let lockQueue: Promise<void> = Promise.resolve();
let lastStorageError: Error | null = null;

// Every read and write goes through one FIFO lock so a live query can never
// observe or race an in-flight transaction on the single sql.js handle.
function withLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const previous = lockQueue;
  let release!: () => void;
  lockQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  return previous.then(async () => {
    try {
      return await fn();
    } finally {
      release();
    }
  });
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser ini tidak menyediakan IndexedDB untuk menyimpan data lokal.'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(IDB_STORE)) {
        database.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka penyimpanan lokal.'));
    request.onblocked = () =>
      reject(new Error('Penyimpanan lokal sedang dipakai tab lain. Tutup tab lain lalu coba lagi.'));
  });
}

async function loadPersistedBytes(): Promise<Uint8Array | null> {
  const database = await openIdb();
  try {
    return await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const request = tx.objectStore(IDB_STORE).get(IDB_KEY);
      request.onsuccess = () => {
        const value = request.result as ArrayBuffer | Uint8Array | undefined;
        if (!value) {
          resolve(null);
          return;
        }
        resolve(value instanceof Uint8Array ? value : new Uint8Array(value));
      };
      request.onerror = () => reject(request.error ?? new Error('Gagal membaca database lokal.'));
    });
  } finally {
    database.close();
  }
}

async function savePersistedBytes(bytes: Uint8Array): Promise<void> {
  const database = await openIdb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      tx.objectStore(IDB_STORE).put(copy, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan data ke penyimpanan lokal.'));
      tx.onabort = () => reject(tx.error ?? new Error('Penyimpanan data dibatalkan oleh browser.'));
    });
  } finally {
    database.close();
  }
}

async function deletePersistedBytes(): Promise<void> {
  const database = await openIdb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menghapus database lokal.'));
    });
  } finally {
    database.close();
  }
}

function normalizeParams(params?: DbParams): SqlValue[] {
  return (params ?? []).map((value) => (value === undefined ? null : value));
}

function rowsFromExec(database: Database, sql: string, params?: DbParams): Array<Record<string, unknown>> {
  const result = database.exec(sql, normalizeParams(params));
  if (result.length === 0) return [];
  const { columns, values } = result[0];
  return values.map((row) => {
    const obj: Record<string, unknown> = {};
    for (let i = 0; i < columns.length; i += 1) {
      obj[columns[i]] = row[i];
    }
    return obj;
  });
}

function requireDb(): Database {
  if (!rawDb) throw new Error('Database lokal belum siap.');
  return rawDb;
}

function createTxnAdapter(getDatabase: () => Database): DbConnection {
  return {
    async getAllAsync<T>(sql: string, params?: DbParams): Promise<T[]> {
      return rowsFromExec(getDatabase(), sql, params) as T[];
    },
    async getFirstAsync<T>(sql: string, params?: DbParams): Promise<T | null> {
      const rows = rowsFromExec(getDatabase(), sql, params);
      return (rows[0] as T | undefined) ?? null;
    },
    async runAsync(sql: string, params?: DbParams): Promise<{ changes: number }> {
      const database = getDatabase();
      database.run(sql, normalizeParams(params));
      return { changes: database.getRowsModified() };
    },
    async execAsync(sql: string): Promise<void> {
      getDatabase().exec(sql);
    },
  };
}

const liveAdapter: DbConnection = {
  getAllAsync<T>(sql: string, params?: DbParams): Promise<T[]> {
    return withLock(() => rowsFromExec(requireDb(), sql, params) as T[]);
  },
  getFirstAsync<T>(sql: string, params?: DbParams): Promise<T | null> {
    return withLock(() => {
      const rows = rowsFromExec(requireDb(), sql, params);
      return (rows[0] as T | undefined) ?? null;
    });
  },
  runAsync(sql: string, params?: DbParams): Promise<{ changes: number }> {
    return withLock(() => {
      const database = requireDb();
      database.run(sql, normalizeParams(params));
      const changes = database.getRowsModified();
      schedulePersist();
      return { changes };
    });
  },
  execAsync(sql: string): Promise<void> {
    return withLock(() => {
      requireDb().exec(sql);
      schedulePersist();
    });
  },
};

// The snapshot is taken synchronously while the lock is still held so a later
// mutation cannot be skipped, while the IndexedDB write itself stays off-lock.
function schedulePersist(): void {
  if (!rawDb) return;
  const snapshot = rawDb.export();
  persistQueue = persistQueue
    .then(() => savePersistedBytes(snapshot))
    .catch((error: unknown) => {
      lastStorageError = error instanceof Error ? error : new Error('Gagal menyimpan data lokal.');
      console.error(lastStorageError);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('moneyflow:storage-error', { detail: lastStorageError.message })
        );
      }
    });
}

export async function flushPersistence(): Promise<void> {
  await persistQueue;
}

export function getLastStorageError(): Error | null {
  return lastStorageError;
}

async function loadSqlModule(): Promise<SqlJsStatic> {
  if (sqlModule) return sqlModule;
  const config = typeof window !== 'undefined' ? { locateFile: () => wasmUrl } : undefined;
  sqlModule = await initSqlJs(config);
  return sqlModule;
}

function seedDatabase(database: Database): void {
  database.run('BEGIN');
  try {
    const versionRows = rowsFromExec(database, "SELECT value FROM app_meta WHERE key = 'schema_version'");
    const currentVersion = versionRows[0] ? Number(versionRows[0].value) : 0;
    if (!Number.isFinite(currentVersion) || currentVersion < SCHEMA_VERSION) {
      database.run("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('schema_version', ?)", [
        String(SCHEMA_VERSION),
      ]);
    }

    database.run("INSERT OR IGNORE INTO app_meta (key, value) VALUES ('default_wallet_id', ?)", [
      DEFAULT_WALLET_ID,
    ]);

    const walletCount = rowsFromExec(database, 'SELECT COUNT(*) AS count FROM wallets')[0];
    if (!walletCount || Number(walletCount.count) === 0) {
      database.run(
        `INSERT OR IGNORE INTO wallets (id, name, type, initial_balance, currency, include_in_safe_to_spend, is_archived)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [DEFAULT_WALLET_ID, 'Tunai', 'cash', 0, 'IDR', 1, 0]
      );
    }

    const catCount = rowsFromExec(database, 'SELECT COUNT(*) AS count FROM categories')[0];
    if (!catCount || Number(catCount.count) === 0) {
      for (const cat of DEFAULT_CATEGORIES) {
        database.run(
          `INSERT OR IGNORE INTO categories (id, name, type, icon, color, parent_id, is_archived)
           VALUES (?, ?, ?, ?, ?, ?, 0)`,
          [cat.id, cat.name, cat.type, cat.icon, cat.color, cat.parent_id]
        );
      }
    }

    const defaults: Array<[string, string]> = [
      ['last_backup_at', ''],
      ['pin_hash', ''],
      ['pin_salt', ''],
      ['pin_length', ''],
      ['biometric_enabled', '0'],
      ['theme_mode', 'light'],
      ['palette_id', 'forest'],
    ];
    for (const [key, value] of defaults) {
      database.run('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)', [key, value]);
    }
    database.run('COMMIT');
  } catch (error) {
    try {
      database.run('ROLLBACK');
    } catch {
      // Ignore rollback failure on an already aborted handle.
    }
    throw error;
  }
}

async function initialize(): Promise<DbConnection> {
  const SQL = await loadSqlModule();
  const saved = await loadPersistedBytes();
  let database: Database;
  try {
    database = saved && saved.byteLength > 0 ? new SQL.Database(saved) : new SQL.Database();
  } catch {
    throw new Error(
      'File database lokal rusak dan tidak bisa dibuka. Hapus data situs ini lewat pengaturan browser untuk memulai ulang.'
    );
  }

  rawDb = database;
  database.run('PRAGMA foreign_keys = ON;');
  database.exec(CREATE_TABLES_SQL);
  seedDatabase(database);
  schedulePersist();
  await flushPersistence();
  return liveAdapter;
}

export async function initDatabase(): Promise<DbConnection> {
  if (rawDb) return liveAdapter;
  if (!initPromise) {
    initPromise = initialize().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
}

export async function getDb(): Promise<DbConnection> {
  return initDatabase();
}

export async function runInTransaction<T>(fn: (txn: DbConnection) => Promise<T>): Promise<T> {
  await initDatabase();
  return withLock(async () => {
    const database = requireDb();
    database.run('BEGIN IMMEDIATE');
    const txn = createTxnAdapter(() => database);
    try {
      const result = await fn(txn);
      database.run('COMMIT');
      schedulePersist();
      return result;
    } catch (error) {
      try {
        database.run('ROLLBACK');
      } catch {
        // Ignore rollback failure; the original error is more useful.
      }
      throw error;
    }
  });
}

async function releaseInMemory(): Promise<void> {
  await withLock(async () => {
    await flushPersistence();
    rawDb?.close();
    rawDb = null;
    initPromise = null;
    persistQueue = Promise.resolve();
    lastStorageError = null;
  });
}

export async function resetDatabase(): Promise<DbConnection> {
  await releaseInMemory();
  await deletePersistedBytes();
  return initDatabase();
}

export async function closeDatabaseForTests(): Promise<void> {
  await releaseInMemory();
  sqlModule = null;
  try {
    await deletePersistedBytes();
  } catch {
    // fake-indexeddb has no database before the first open; nothing to delete.
  }
}

// Closes the in-memory handle without deleting IndexedDB so the next init
// exercises the real load-from-disk path in tests.
export async function reopenDatabaseForTests(): Promise<void> {
  await releaseInMemory();
}
