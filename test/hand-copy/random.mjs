export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleSlots(pool, { count, seed = 1, include = [] }) {
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > 1000 ||
    !Number.isSafeInteger(seed) ||
    !Array.isArray(include) ||
    include.length > count ||
    (include.length < count && pool.length === 0)
  )
    throw new Error("Invalid sample count, seed, or required slots");
  const random = mulberry32(seed);
  const slots = [...include];
  // The slots left over go to whichever of the pool has the fewest so far,
  // so that no item of a pair stands five times beside the other's once.
  const key = (item) => JSON.stringify(item);
  const used = new Map(pool.map((item) => [key(item), 0]));
  for (const item of slots)
    if (used.has(key(item))) used.set(key(item), used.get(key(item)) + 1);
  while (slots.length < count) {
    const fewest = Math.min(...used.values());
    const rarest = pool.filter((item) => used.get(key(item)) === fewest);
    const item = rarest[Math.floor(random() * rarest.length)];
    used.set(key(item), fewest + 1);
    slots.push(item);
  }
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  return slots;
}
