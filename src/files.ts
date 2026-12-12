import type { Study } from "./tiering.ts"

const DB_NAME = "halden-archive"
const STORE = "files"

/** Browser copies are kept only up to this size. Larger scans are still indexed. */
export const MAX_STORED_BYTES = 250 * 1024 * 1024

export function fileStatus(study: Study): string {
  if (study.example) return "Example record. No scan file is attached."
  if (study.stored) return "A copy of the file is saved in this browser."
  if (study.sizeBytes > MAX_STORED_BYTES) {
    return "Registered by name, size, and header. This file is over 250 MB, so the browser keeps the record without a second full copy."
  }
  return "Registered by name, size, and header. This browser could not keep a copy of the file."
}

export async function putBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDb()
  try {
    await runTransaction(db, "readwrite", (store) => {
      store.put(blob, id)
    })
  } finally {
    db.close()
  }
}

export async function getBlob(id: string): Promise<Blob | null> {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly")
      const request = tx.objectStore(STORE).get(id)
      request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null)
      request.onerror = () => reject(request.error ?? new Error("Could not read the file"))
    })
  } finally {
    db.close()
  }
}

export async function deleteBlob(id: string): Promise<void> {
  const db = await openDb()
  try {
    await runTransaction(db, "readwrite", (store) => {
      store.delete(id)
    })
  } finally {
    db.close()
  }
}

export async function clearBlobs(): Promise<void> {
  const db = await openDb()
  try {
    await runTransaction(db, "readwrite", (store) => {
      store.clear()
    })
  } finally {
    db.close()
  }
}

export async function downloadBlob(blob: Blob, fileName: string): Promise<void> {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = fileName || "study"
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("Could not open archive storage"))
  })
}

function runTransaction(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error("Archive storage failed"))
    tx.onabort = () => reject(tx.error ?? new Error("Archive storage was aborted"))
    work(tx.objectStore(STORE))
  })
}
