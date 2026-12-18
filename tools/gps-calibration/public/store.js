// Everything recorded stays in IndexedDB of this phone, one database per map. Each point and each fix of the route
// is written at once, so a closed tab or an empty battery loses nothing.

const request = (value) => new Promise((resolve, reject) => {
  value.onsuccess = () => resolve(value.result)
  value.onerror = () => reject(value.error)
})

export async function openStore(mapId) {
  const opening = indexedDB.open(`gps-kalibrierung-${mapId}`, 1)
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('points', { keyPath: 'id' })
    opening.result.createObjectStore('fixes', { autoIncrement: true })
  }
  const database = await request(opening)
  const run = (name, mode, action) => new Promise((resolve, reject) => {
    // Strict: done means written to the disk, not only handed to the system. Phones switch off without warning.
    const transaction = database.transaction(name, mode, { durability: 'strict' })
    const result = action(transaction.objectStore(name))
    transaction.oncomplete = () => resolve(result.result)
    transaction.onerror = transaction.onabort = () => reject(transaction.error)
  })
  return {
    points: () => run('points', 'readonly', (store) => store.getAll()),
    savePoint: (point) => run('points', 'readwrite', (store) => store.put(point)),
    deletePoint: (id) => run('points', 'readwrite', (store) => store.delete(id)),
    fixes: () => run('fixes', 'readonly', (store) => store.getAll()),
    addFix: (fix) => run('fixes', 'readwrite', (store) => store.add(fix)),
    async wipe() {
      await run('points', 'readwrite', (store) => store.clear())
      await run('fixes', 'readwrite', (store) => store.clear())
    },
  }
}
