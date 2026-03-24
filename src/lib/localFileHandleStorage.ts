const DB_NAME = 'role-flow-local-files'
const STORE_NAME = 'handles'
const WORKSPACE_DIRECTORY_KEY = '__workspace_directory__'

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }

    const request = indexedDB.open(DB_NAME, 1)

    request.onupgradeneeded = () => {
      const database = request.result

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME)
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
}

export async function getLocalFlowFileHandle(flowId: string): Promise<FileSystemFileHandle | null> {
  const database = await openDatabase()

  if (!database) {
    return null
  }

  return new Promise((resolve) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.get(flowId)

    request.onsuccess = () => {
      resolve((request.result as FileSystemFileHandle | undefined) ?? null)
    }
    request.onerror = () => resolve(null)
    transaction.oncomplete = () => database.close()
  })
}

export async function setLocalFlowFileHandle(flowId: string, handle: FileSystemFileHandle) {
  const database = await openDatabase()

  if (!database) {
    return
  }

  await new Promise<void>((resolve) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put(handle, flowId)
    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onerror = () => {
      database.close()
      resolve()
    }
  })
}

export async function deleteLocalFlowFileHandle(flowId: string) {
  const database = await openDatabase()

  if (!database) {
    return
  }

  await new Promise<void>((resolve) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).delete(flowId)
    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onerror = () => {
      database.close()
      resolve()
    }
  })
}

export async function getWorkspaceDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  const database = await openDatabase()

  if (!database) {
    return null
  }

  return new Promise((resolve) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.get(WORKSPACE_DIRECTORY_KEY)

    request.onsuccess = () => {
      resolve((request.result as FileSystemDirectoryHandle | undefined) ?? null)
    }
    request.onerror = () => resolve(null)
    transaction.oncomplete = () => database.close()
  })
}

export async function setWorkspaceDirectoryHandle(handle: FileSystemDirectoryHandle) {
  const database = await openDatabase()

  if (!database) {
    return
  }

  await new Promise<void>((resolve) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put(handle, WORKSPACE_DIRECTORY_KEY)
    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onerror = () => {
      database.close()
      resolve()
    }
  })
}

export async function deleteWorkspaceDirectoryHandle() {
  const database = await openDatabase()

  if (!database) {
    return
  }

  await new Promise<void>((resolve) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).delete(WORKSPACE_DIRECTORY_KEY)
    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onerror = () => {
      database.close()
      resolve()
    }
  })
}
