import {
  InformalWorkforceEntry,
  Position,
  RetirementDeferralEntry,
  SavedRequestSnapshot,
  UploadSyncReport,
  WaitingForPositionEntry
} from '../types';
import { PastRetirementRecord } from '../data/mockData';
import type { ImportedFacilityStatsMap } from './excelParserCore';

const DB_NAME = 'mop_hr_positions_db';
const DB_VERSION = 2;
const STORE_NAME = 'kv_store';
const POSITIONS_STORE_NAME = 'positions_store';

const KEY_POSITIONS = 'positions';
const KEY_POSITIONS_MIGRATED = 'positions_migrated';
const KEY_PAST_RETIREMENTS = 'pastRetirements';
const KEY_PAST_RETIREMENTS_RAW_FILE = 'pastRetirementsRawFile';
const KEY_FACILITY_STATS = 'facilityStats';
const KEY_DEFERRAL_ENTRIES = 'retirementDeferralEntries';
const KEY_WAITING_ENTRIES = 'waitingForPositionEntries';
const KEY_CONTRACTOR_ENTRIES = 'informalContractorEntries';
const KEY_TEMP_CONTRACT_ENTRIES = 'informalTempContractEntries';
const KEY_REQUEST_SNAPSHOTS = 'requestSnapshots';
const KEY_UPLOAD_SYNC_REPORTS = 'uploadSyncReports';

const CHUNK_SIZE = 400;

let dbPromise: Promise<IDBDatabase> | null = null;
let bulkSaveGeneration = 0;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('IndexedDB is not supported in this environment'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(POSITIONS_STORE_NAME)) {
        db.createObjectStore(POSITIONS_STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB'));
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDB open request was blocked'));
    };
  });

  return dbPromise;
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(key);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function yieldToEventLoop(): Promise<void> {
  return new Promise(resolve => {
    window.setTimeout(resolve, 16);
  });
}

async function clearPositionsObjectStore(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(POSITIONS_STORE_NAME, 'readwrite');
    const store = tx.objectStore(POSITIONS_STORE_NAME);
    store.clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function putPositionsChunk(positions: Position[], start: number, end: number): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(POSITIONS_STORE_NAME, 'readwrite');
    const store = tx.objectStore(POSITIONS_STORE_NAME);
    for (let i = start; i < end; i += 1) {
      store.put(positions[i]);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export interface LoadPositionsResult {
  positions: Position[] | undefined;
  fromLegacy: boolean;
}

export async function loadPositionsFromDbWithMeta(): Promise<LoadPositionsResult> {
  try {
    const db = await openDb();
    const rows = await new Promise<Position[]>((resolve, reject) => {
      const tx = db.transaction(POSITIONS_STORE_NAME, 'readonly');
      const store = tx.objectStore(POSITIONS_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as Position[]) || []);
      req.onerror = () => reject(req.error);
    });

    if (rows.length > 0) {
      return { positions: rows, fromLegacy: false };
    }

    const migratedFlag = await idbGet<boolean>(KEY_POSITIONS_MIGRATED);
    if (migratedFlag === true) {
      return { positions: [], fromLegacy: false };
    }

    // One-time seamless migration from legacy single-key array storage (caller saves once after normalization)
    const legacy = await idbGet<Position[]>(KEY_POSITIONS);
    if (Array.isArray(legacy)) {
      return { positions: legacy, fromLegacy: true };
    }

    return { positions: undefined, fromLegacy: false };
  } catch {
    return { positions: undefined, fromLegacy: false };
  }
}

export async function loadPositionsFromDb(): Promise<Position[] | undefined> {
  const result = await loadPositionsFromDbWithMeta();
  if (result.fromLegacy && Array.isArray(result.positions)) {
    void savePositionsToDb(result.positions).then(() => idbDelete(KEY_POSITIONS).catch(() => {}));
  }
  return result.positions;
}

export async function savePositionsToDb(positions: Position[]): Promise<void> {
  const myGen = ++bulkSaveGeneration;
  try {
    await clearPositionsObjectStore();
    if (myGen !== bulkSaveGeneration) return;

    for (let start = 0; start < positions.length; start += CHUNK_SIZE) {
      if (myGen !== bulkSaveGeneration) return;
      const end = Math.min(start + CHUNK_SIZE, positions.length);
      await putPositionsChunk(positions, start, end);
      if (end < positions.length) {
        await yieldToEventLoop();
      }
    }

    if (myGen !== bulkSaveGeneration) return;
    await idbSet(KEY_POSITIONS_MIGRATED, true);
    await idbDelete(KEY_POSITIONS).catch(() => {});
  } catch {
    // ignore storage errors
  }
}

export async function saveSinglePositionToDb(position: Position): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(POSITIONS_STORE_NAME, 'readwrite');
      tx.objectStore(POSITIONS_STORE_NAME).put(position);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors
  }
}

export async function savePositionsBatchToDb(positions: Position[]): Promise<void> {
  if (positions.length === 0) return;
  if (positions.length === 1) {
    await saveSinglePositionToDb(positions[0]);
    return;
  }

  try {
    for (let start = 0; start < positions.length; start += CHUNK_SIZE) {
      const end = Math.min(start + CHUNK_SIZE, positions.length);
      await putPositionsChunk(positions, start, end);
      if (end < positions.length) {
        await yieldToEventLoop();
      }
    }
  } catch {
    // ignore storage errors
  }
}

export async function deleteSinglePositionFromDb(positionId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(POSITIONS_STORE_NAME, 'readwrite');
      tx.objectStore(POSITIONS_STORE_NAME).delete(positionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors
  }
}

export async function clearPositionsFromDb(): Promise<void> {
  bulkSaveGeneration += 1;
  try {
    await clearPositionsObjectStore();
    await idbDelete(KEY_POSITIONS);
    await idbDelete(KEY_POSITIONS_MIGRATED);
  } catch {
    // ignore
  }
}

export async function loadPastRetirementsFromDb(): Promise<PastRetirementRecord[] | undefined> {
  try {
    return await idbGet<PastRetirementRecord[]>(KEY_PAST_RETIREMENTS);
  } catch {
    return undefined;
  }
}

export async function savePastRetirementsToDb(records: PastRetirementRecord[]): Promise<void> {
  try {
    await idbSet(KEY_PAST_RETIREMENTS, records);
  } catch {
    // ignore
  }
}

export async function clearPastRetirementsFromDb(): Promise<void> {
  try {
    await idbDelete(KEY_PAST_RETIREMENTS);
  } catch {
    // ignore
  }
}

export interface StoredPastRetRawFile {
  name: string;
  type: string;
  buffer: ArrayBuffer;
}

const MAX_RAW_FILE_BYTES = 25 * 1024 * 1024;

export async function savePastRetirementsRawFile(file: File): Promise<void> {
  try {
    if (file.size > MAX_RAW_FILE_BYTES) return;
    const buffer = await file.arrayBuffer();
    const record: StoredPastRetRawFile = {
      name: file.name,
      type: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer
    };
    await idbSet(KEY_PAST_RETIREMENTS_RAW_FILE, record);
  } catch {
    // ignore quota / storage errors
  }
}

export async function loadPastRetirementsRawFile(): Promise<File | null> {
  try {
    const saved = await idbGet<StoredPastRetRawFile>(KEY_PAST_RETIREMENTS_RAW_FILE);
    if (!saved || !saved.buffer || !saved.name) return null;
    return new File([saved.buffer], saved.name, { type: saved.type });
  } catch {
    return null;
  }
}

export async function clearPastRetirementsRawFile(): Promise<void> {
  try {
    await idbDelete(KEY_PAST_RETIREMENTS_RAW_FILE);
  } catch {
    // ignore
  }
}

export async function loadFacilityStatsFromDb(): Promise<ImportedFacilityStatsMap | undefined> {
  try {
    return await idbGet<ImportedFacilityStatsMap>(KEY_FACILITY_STATS);
  } catch {
    return undefined;
  }
}

export async function saveFacilityStatsToDb(stats: ImportedFacilityStatsMap): Promise<void> {
  try {
    await idbSet(KEY_FACILITY_STATS, stats);
  } catch {
    // ignore
  }
}

export async function clearFacilityStatsFromDb(): Promise<void> {
  try {
    await idbDelete(KEY_FACILITY_STATS);
  } catch {
    // ignore
  }
}

export async function loadDeferralEntriesFromDb(): Promise<RetirementDeferralEntry[] | undefined> {
  try {
    return await idbGet<RetirementDeferralEntry[]>(KEY_DEFERRAL_ENTRIES);
  } catch {
    return undefined;
  }
}

export async function saveDeferralEntriesToDb(entries: RetirementDeferralEntry[]): Promise<void> {
  try {
    await idbSet(KEY_DEFERRAL_ENTRIES, entries);
  } catch {
    // ignore
  }
}

export async function clearDeferralEntriesFromDb(): Promise<void> {
  try {
    await idbDelete(KEY_DEFERRAL_ENTRIES);
  } catch {
    // ignore
  }
}

export async function loadWaitingEntriesFromDb(): Promise<WaitingForPositionEntry[] | undefined> {
  try {
    return await idbGet<WaitingForPositionEntry[]>(KEY_WAITING_ENTRIES);
  } catch {
    return undefined;
  }
}

export async function saveWaitingEntriesToDb(entries: WaitingForPositionEntry[]): Promise<void> {
  try {
    await idbSet(KEY_WAITING_ENTRIES, entries);
  } catch {
    // ignore
  }
}

export async function clearWaitingEntriesFromDb(): Promise<void> {
  try {
    await idbDelete(KEY_WAITING_ENTRIES);
  } catch {
    // ignore
  }
}

function getInformalStorageKey(category: 'contractor' | 'temp_contract'): string {
  return category === 'contractor' ? KEY_CONTRACTOR_ENTRIES : KEY_TEMP_CONTRACT_ENTRIES;
}

export async function loadInformalEntriesFromDb(
  category: 'contractor' | 'temp_contract'
): Promise<InformalWorkforceEntry[] | undefined> {
  try {
    return await idbGet<InformalWorkforceEntry[]>(getInformalStorageKey(category));
  } catch {
    return undefined;
  }
}

export async function saveInformalEntriesToDb(
  category: 'contractor' | 'temp_contract',
  entries: InformalWorkforceEntry[]
): Promise<void> {
  try {
    await idbSet(getInformalStorageKey(category), entries);
  } catch {
    // ignore
  }
}

export async function clearInformalEntriesFromDb(
  category: 'contractor' | 'temp_contract'
): Promise<void> {
  try {
    await idbDelete(getInformalStorageKey(category));
  } catch {
    // ignore
  }
}

export async function loadRequestSnapshotsFromDb(): Promise<SavedRequestSnapshot[] | undefined> {
  try {
    return await idbGet<SavedRequestSnapshot[]>(KEY_REQUEST_SNAPSHOTS);
  } catch {
    return undefined;
  }
}

export async function saveRequestSnapshotsToDb(
  snapshots: SavedRequestSnapshot[]
): Promise<void> {
  try {
    await idbSet(KEY_REQUEST_SNAPSHOTS, snapshots);
  } catch {
    // ignore
  }
}

export async function clearRequestSnapshotsFromDb(): Promise<void> {
  try {
    await idbDelete(KEY_REQUEST_SNAPSHOTS);
  } catch {
    // ignore
  }
}

export async function loadUploadSyncReportsFromDb(): Promise<UploadSyncReport[] | undefined> {
  try {
    return await idbGet<UploadSyncReport[]>(KEY_UPLOAD_SYNC_REPORTS);
  } catch {
    return undefined;
  }
}

export async function saveUploadSyncReportsToDb(
  reports: UploadSyncReport[]
): Promise<void> {
  try {
    await idbSet(KEY_UPLOAD_SYNC_REPORTS, reports);
  } catch {
    // ignore
  }
}
