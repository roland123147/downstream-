import type { Category } from "./reports";

export interface QueuedReport {
  clientRequestId: string;
  category: Category;
  description: string;
  photo: Blob;
  latitude: number;
  longitude: number;
  queuedAt: string;
}

const DATABASE_NAME = "downstream-offline-reports";
const DATABASE_VERSION = 1;
const STORE_NAME = "reports";

function openQueue(): Promise<IDBDatabase> {
  if (!("indexedDB" in window)) {
    return Promise.reject(new Error("Offline report storage is unavailable."));
  }
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, {
        keyPath: "clientRequestId",
      });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not open offline report storage."));
  });
}

async function queueRequest<T>(
  mode: IDBTransactionMode,
  createRequest: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openQueue();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = createRequest(transaction.objectStore(STORE_NAME));
    let result: T;
    request.onsuccess = () => {
      result = request.result;
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Offline report storage failed."));
    };
    transaction.oncomplete = () => {
      database.close();
      resolve(result);
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Offline report storage failed."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("Offline report storage was interrupted."));
    };
  });
}

export async function saveQueuedReport(report: QueuedReport): Promise<void> {
  await queueRequest("readwrite", (store) => store.put(report));
}

export async function getQueuedReports(): Promise<QueuedReport[]> {
  const reports = await queueRequest<QueuedReport[]>("readonly", (store) =>
    store.getAll(),
  );
  return reports.sort((first, second) =>
    first.queuedAt.localeCompare(second.queuedAt),
  );
}

export async function removeQueuedReport(clientRequestId: string): Promise<void> {
  await queueRequest("readwrite", (store) => store.delete(clientRequestId));
}

export async function getQueuedReportCount(): Promise<number> {
  return queueRequest<number>("readonly", (store) => store.count());
}
