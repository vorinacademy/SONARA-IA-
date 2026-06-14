import type { TranscriptionJob } from '../types';

const DB_NAME = 'VorinTranscribeDB';
const STORE_NAME = 'transcription_jobs';
const DB_VERSION = 1;

export function initDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
  });
}

export async function saveJob(job: TranscriptionJob): Promise<void> {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    
    // Fazer uma cópia limpa do job sem funções, apenas com dados brutos para gravação segura
    const cleanJob = {
      id: job.id,
      title: job.title,
      date: job.date,
      duration: job.duration,
      durationSeconds: job.durationSeconds,
      fileSize: job.fileSize,
      type: job.type,
      status: job.status,
      currentChunkIndex: job.currentChunkIndex,
      totalChunks: job.totalChunks,
      chunks: (job.chunks || []).map(c => ({
        index: c.index,
        status: c.status,
        progress: c.progress,
        text: c.text,
        transcript: c.transcript
      })),
      error: job.error,
      audioBlob: job.audioBlob // Blobs são suportados nativamente pelo IndexedDB!
    };

    const request = store.put(cleanJob);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
}

export async function getJob(id: string): Promise<TranscriptionJob | null> {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(id);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result || null);
  });
}

export async function getAllJobs(): Promise<TranscriptionJob[]> {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result || []);
  });
}

export async function deleteJob(id: string): Promise<void> {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(id);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
}
