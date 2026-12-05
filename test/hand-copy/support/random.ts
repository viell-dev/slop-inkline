// Seeded randomness, so that the same seed gives the same examples, layouts,
// and packets on any machine.

/** A seeded generator whose state can be kept and later given as a seed. */
export interface SeededRandom {
  /** The next number, from 0 up to 1. */
  next(): number;
  /** The state now: as a seed, it goes on with the same numbers. */
  state(): number;
}

/** A generator of numbers from 0 up to 1, the same for a seed anywhere. */
export function seededRandom(seed: number): SeededRandom {
  let state = seed >>> 0;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    state: () => state,
  };
}

/** A generator of numbers from 0 up to 1, the same for a seed anywhere. */
export function mulberry32(seed: number): () => number {
  const random = seededRandom(seed);
  return () => random.next();
}

export interface SampleOptions<T> {
  /** How many slots to fill, from 1 to 1000. */
  count: number;
  seed?: number;
  /** Items that take a slot each whatever the seed. */
  include?: readonly T[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A sample as a plan or a layout gives it, its items checked by `isItem`. */
export function parseSample<T>(
  value: unknown,
  isItem: (item: unknown) => item is T,
): SampleOptions<T> {
  const include: unknown = isRecord(value) ? value.include : undefined;
  if (
    !isRecord(value) ||
    typeof value.count !== "number" ||
    (value.seed !== undefined && typeof value.seed !== "number") ||
    (include !== undefined &&
      !(Array.isArray(include) && include.every(isItem)))
  )
    throw new Error("Invalid sample count, seed, or required slots");
  return {
    count: value.count,
    ...(value.seed === undefined ? {} : { seed: value.seed }),
    ...(Array.isArray(include) ? { include: include.filter(isItem) } : {}),
  };
}

/** What a layout or a plan lists: data that JSON can hold. */
type Listed = string | number | boolean | object | null;

/**
 * Fills `count` slots from the pool, in a seeded order. Two items are the
 * same item when their JSON is the same.
 */
export function sampleSlots<T extends Listed>(
  pool: readonly T[],
  { count, seed = 1, include = [] }: SampleOptions<T>,
): T[] {
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > 1000 ||
    !Number.isSafeInteger(seed) ||
    include.length > count ||
    (include.length < count && pool.length === 0)
  )
    throw new Error("Invalid sample count, seed, or required slots");
  const random = mulberry32(seed);
  const slots = [...include];
  // The slots left over go to whichever of the pool has the fewest so far,
  // so that no item of a pair stands five times beside the other's once.
  const key = (item: T) => JSON.stringify(item);
  const used = new Map(pool.map((item) => [key(item), 0]));
  const use = (item: T) => {
    const uses = used.get(key(item));
    if (uses !== undefined) used.set(key(item), uses + 1);
  };
  slots.forEach(use);
  while (slots.length < count) {
    const fewest = Math.min(...used.values());
    const rarest = pool.filter((item) => used.get(key(item)) === fewest);
    const item = rarest[Math.floor(random() * rarest.length)];
    if (item === undefined) throw new Error("No item of the pool is left");
    use(item);
    slots.push(item);
  }
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const first = slots[i];
    const second = slots[j];
    if (first === undefined || second === undefined)
      throw new Error("A slot to swap is outside the sample");
    slots[i] = second;
    slots[j] = first;
  }
  return slots;
}
