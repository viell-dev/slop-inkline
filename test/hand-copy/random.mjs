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
  while (slots.length < count)
    slots.push(pool[Math.floor(random() * pool.length)]);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  return slots;
}
