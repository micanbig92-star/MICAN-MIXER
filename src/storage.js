
const DB_NAME = "mican-music-studio";
const DB_VERSION = 1;

let databasePromise;

function openDatabase() {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains("projects")) {
        db.createObjectStore("projects", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("audio")) {
        const audio = db.createObjectStore("audio", {
          keyPath: "id"
        });
        audio.createIndex("projectId", "projectId", {
          unique: false
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      databasePromise = null;
      reject(request.error);
    };
  });

  return databasePromise;
}

async function runTransaction(storeName, mode, operation) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    let result;

    try {
      result = operation(store);
    } catch (error) {
      reject(error);
      return;
    }

    transaction.oncomplete = () => resolve(result?.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function saveProject(project) {
  const saved = {
    ...project,
    id: project.id || crypto.randomUUID(),
    updatedAt: new Date().toISOString()
  };

  await runTransaction("projects", "readwrite", store =>
    store.put(saved)
  );

  return saved;
}

export async function getProjects() {
  return runTransaction("projects", "readonly", store =>
    store.getAll()
  );
}

export async function getProject(id) {
  return runTransaction("projects", "readonly", store =>
    store.get(id)
  );
}

export async function deleteProject(id) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      ["projects", "audio"],
      "readwrite"
    );

    transaction.objectStore("projects").delete(id);

    const audioStore = transaction.objectStore("audio");
    const index = audioStore.index("projectId");
    const request = index.openCursor(IDBKeyRange.only(id));

    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };

    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function saveAudio(projectId, file, details = {}) {
  const audioItem = {
    id: crypto.randomUUID(),
    projectId,
    name: details.name || file.name || "Audio recording",
    type: file.type || "audio/webm",
    blob: file,
    createdAt: new Date().toISOString()
  };

  await runTransaction("audio", "readwrite", store =>
    store.put(audioItem)
  );

  return audioItem;
}

export async function getProjectAudio(projectId) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction("audio", "readonly");
    const index = transaction.objectStore("audio").index("projectId");
    const request = index.getAll(IDBKeyRange.only(projectId));

    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

export async function deleteAudio(id) {
  return runTransaction("audio", "readwrite", store =>
    store.delete(id)
  );
}

export function createAudioUrl(blob) {
  return URL.createObjectURL(blob);
}
