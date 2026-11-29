/**
 * Codec jobs for RetroCompress Lite.
 *
 * These functions do the actual packing and unpacking. They run inside
 * codecWorker.js, or on the page itself when workers are not available.
 */

import { getCodecInstance } from './codecConfig.js';
import { summarizeCodecDecodeTiming } from './timing/codecDecodeTiming.js';

/** Make sure a codec result is a Uint8Array that owns exactly its bytes. */
function toOwnedBytes(value) {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
    const ownsWholeBuffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
    return ownsWholeBuffer ? bytes : bytes.slice();
}

function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

function errorText(error) {
    return error && error.message ? String(error.message) : String(error);
}

const UNPACK_TIMING_BUDGET_MS = 60;
const UNPACK_TIMING_MAX_RUNS = 200;

/**
 * Time the decoder properly. One run of a decoder that takes a fraction of a
 * millisecond mostly measures JIT warm-up, the other workers and the
 * browser's coarse clock. So the decoder is repeated for a short while, in
 * batches long enough for the clock to resolve, and the fastest batch wins.
 *
 * @param {Object} codec
 * @param {Uint8Array} packed
 * @param {number} firstRunMs duration of the run that was just verified
 * @returns {Promise<number>} milliseconds per unpack
 */
async function measureUnpack(codec, packed, firstRunMs) {
    if (firstRunMs >= UNPACK_TIMING_BUDGET_MS) return firstRunMs;

    let best = firstRunMs;
    let batch = 1;
    let runs = 0;
    const deadline = performance.now() + UNPACK_TIMING_BUDGET_MS;
    while (runs < UNPACK_TIMING_MAX_RUNS && performance.now() < deadline) {
        const start = performance.now();
        for (let i = 0; i < batch; i++) await codec.decompress(packed, {});
        const elapsed = performance.now() - start;
        runs += batch;
        if (elapsed < 2) {
            batch *= 2; // too short for the clock; time more runs together
        } else {
            best = Math.min(best, elapsed / batch);
        }
    }
    return best;
}

/**
 * Pack `input`, unpack the result again and compare it with the input.
 * Never throws for a codec failure; the outcome is described in the result.
 *
 * @param {string} codecId
 * @param {Uint8Array} input
 * @returns {Promise<{compressed: Uint8Array|null, compressTime: number,
 *   decompressTime: number, valid: boolean, error: string}>}
 */
export async function roundTrip(codecId, input) {
    const outcome = { compressed: null, compressTime: 0, decompressTime: 0, valid: false, error: '' };
    const codec = await getCodecInstance(codecId);

    let start = performance.now();
    try {
        outcome.compressed = toOwnedBytes(await codec.compress(input, {}));
    } catch (error) {
        outcome.error = `Packing failed: ${errorText(error)}`;
        return outcome;
    } finally {
        outcome.compressTime = performance.now() - start;
    }

    start = performance.now();
    try {
        const unpacked = toOwnedBytes(await codec.decompress(outcome.compressed, {}));
        outcome.decompressTime = performance.now() - start;
        outcome.valid = sameBytes(unpacked, input);
        if (!outcome.valid) {
            outcome.error = 'Unpacked data does not match the original';
        } else {
            outcome.decompressTime = await measureUnpack(codec, outcome.compressed, outcome.decompressTime);
            outcome.z80DecodeTiming = summarizeCodecDecodeTiming(codecId, [
                { name: 'file', bytes: outcome.compressed, outputBytes: input.length }
            ]);
        }
    } catch (error) {
        outcome.decompressTime = performance.now() - start;
        outcome.error = `Unpacking failed: ${errorText(error)}`;
    }
    return outcome;
}

/**
 * Unpack `input` with one codec. Throws when the stream is not valid.
 *
 * @param {string} codecId
 * @param {Uint8Array} input
 * @returns {Promise<{data: Uint8Array, time: number}>}
 */
export async function unpack(codecId, input) {
    const codec = await getCodecInstance(codecId);
    const start = performance.now();
    const data = toOwnedBytes(await codec.decompress(input, {}));
    return { data, time: performance.now() - start };
}
