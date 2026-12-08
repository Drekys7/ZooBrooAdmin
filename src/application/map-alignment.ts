import type { ContentPack } from "./content-pack";

/**
 * Aligning two pictures of the same map, e.g. a printed site plan (where positions were measured)
 * and the interactive background (where the points must sit). Control points that are easy to find
 * on both (corners of buildings, path crossings) give an affine transform: it covers shift, scale,
 * rotation and different crops in one step.
 */
export type Point = { x: number; y: number };
export type ControlPair = { from: Point; to: Point; label?: string };
/** x' = a·x + b·y + c,  y' = d·x + e·y + f */
export type AffineTransform = { a: number; b: number; c: number; d: number; e: number; f: number };
export type AlignmentFit = { transform: AffineTransform; errors: Array<{ label?: string; error: number }>; maxError: number };

export function applyAffine(transform: AffineTransform, point: Point): Point {
  return { x: transform.a * point.x + transform.b * point.y + transform.c, y: transform.d * point.x + transform.e * point.y + transform.f };
}

/** Least-squares affine transform from at least three control pairs that are not on one line. */
export function fitAffine(pairs: readonly ControlPair[]): AlignmentFit {
  if (pairs.length < 3) throw new Error("Mindestens drei Passpunkte nötig.");
  // Normal equations: (AᵀA)·p = Aᵀ·b with rows [x, y, 1], solved for x' and y' separately.
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const vx = [0, 0, 0], vy = [0, 0, 0];
  for (const { from, to } of pairs) {
    const row = [from.x, from.y, 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) m[i]![j]! += row[i]! * row[j]!;
      vx[i]! += row[i]! * to.x;
      vy[i]! += row[i]! * to.y;
    }
  }
  const px = solve3(m, vx), py = solve3(m, vy);
  if (!px || !py) throw new Error("Die Passpunkte liegen (fast) auf einer Linie. Bitte Punkte aus verschiedenen Ecken der Karte wählen.");
  const transform = { a: px[0]!, b: px[1]!, c: px[2]!, d: py[0]!, e: py[1]!, f: py[2]! };
  const errors = pairs.map((pair) => {
    const mapped = applyAffine(transform, pair.from);
    return { ...(pair.label ? { label: pair.label } : {}), error: Math.hypot(mapped.x - pair.to.x, mapped.y - pair.to.y) };
  });
  return { transform, errors, maxError: Math.max(...errors.map((entry) => entry.error)) };
}

function solve3(matrix: number[][], vector: number[]): number[] | undefined {
  const a = matrix.map((row, index) => [...row, vector[index]!]);
  for (let column = 0; column < 3; column++) {
    let pivot = column;
    for (let row = column + 1; row < 3; row++) if (Math.abs(a[row]![column]!) > Math.abs(a[pivot]![column]!)) pivot = row;
    const scale = Math.max(...a.map((row) => Math.abs(row[column]!)), 1);
    if (Math.abs(a[pivot]![column]!) < 1e-9 * scale) return undefined;
    [a[column], a[pivot]] = [a[pivot]!, a[column]!];
    for (let row = 0; row < 3; row++) {
      if (row === column) continue;
      const factor = a[row]![column]! / a[column]![column]!;
      for (let k = column; k < 4; k++) a[row]![k]! -= factor * a[column]![k]!;
    }
  }
  return a.map((row, index) => row[3]! / row[index]!);
}

/**
 * Moves every pixel position of the pack into the target picture and sets its size as the new
 * reference. Normalized positions are left alone; they already refer to the background.
 */
export function transformContentPack(pack: ContentPack, transform: AffineTransform, target: { width: number; height: number }): ContentPack {
  const round = (value: number) => Math.round(value * 10) / 10;
  const move = <T extends { position?: { x: number; y: number } | { normalized: { x: number; y: number } } }>(entry: T): T => {
    if (!entry.position || "normalized" in entry.position) return entry;
    const mapped = applyAffine(transform, entry.position);
    return { ...entry, position: { x: round(mapped.x), y: round(mapped.y) } };
  };
  return {
    ...pack,
    reference: { width: target.width, height: target.height },
    items: pack.items?.map(move),
    ...(pack.zones ? { zones: pack.zones.map(move) } : {}),
  };
}
