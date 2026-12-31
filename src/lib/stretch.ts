/**
 * Time-stretch a short selection without resampling the pitches. Each grain keeps
 * the original sample spacing. Choose a nearby source offset that matches the
 * previous grain's tail, then crossfade. Use one offset for all channels.
 * Inputs are subarrays of the selection. Never search outside those boundaries.
 */
export async function stretchPassage(
  input: Float32Array[], output: Float32Array[], sampleRate: number, cancelled: () => boolean,
): Promise<boolean> {
  const size = input[0].length, length = output[0].length;
  const count = Math.max(2, Math.round(length / (sampleRate * .018)));
  const boundary = (i: number) => Math.round(i * length / count);
  const search = Math.round(sampleRate * .008);
  const stride = Math.max(1, Math.round(sampleRate / 8000));
  let previousEnd = 0, deadline = performance.now() + 6;

  for (let i = 0; i < count - 1; i++) {
    if (cancelled()) return false;
    const at = boundary(i), end = boundary(i + 2), width = end - at;
    const overlap = previousEnd - at;
    const last = size - width;
    const target = Math.min(last, Math.round(at * size / length));
    let offset = target;
    if (i === count - 2 && i > 0) offset = last;
    else if (overlap > 0) {
      // Minimize error in a sparse set of samples, then refine at single-frame resolution.
      const skip = Math.max(1, Math.floor(overlap / 40));
      let best = Infinity;
      function compare(candidate: number) {
        let cost = 0;
        for (let c = 0; c < input.length; c++) {
          const src = input[c], dest = output[c];
          for (let j = 0; j < overlap; j += skip) {
            const error = dest[at + j] - src[candidate + j];
            cost += error * error;
          }
        }
        if (cost < best) { best = cost; offset = candidate; }
      }
      compare(target);
      const left = Math.max(0, target - search), right = Math.min(last, target + search);
      for (let n = left; n <= right; n += stride) compare(n);
      const center = offset;
      for (let n = Math.max(left, center - stride); n <= Math.min(right, center + stride); n++) compare(n);
    }
    for (let c = 0; c < input.length; c++) {
      const src = input[c], dest = output[c];
      for (let j = 0; j < overlap; j++) {
        const amount = j / overlap;
        dest[at + j] += (src[offset + j] - dest[at + j]) * amount;
      }
      dest.set(src.subarray(offset + overlap, offset + width), at + overlap);
    }
    previousEnd = end;
    if (performance.now() > deadline) {
      await new Promise(resolve => setTimeout(resolve, 0));
      deadline = performance.now() + 6;
    }
  }
  return !cancelled();
}
