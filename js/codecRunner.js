/**
 * Codec jobs for RetroCompress Lite.
 *
 * These functions do the actual packing and unpacking. They run inside
 * codecWorker.js, or on the page itself when workers are not available.
 */

import { getCodecInstance } from './codecConfig.js';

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
        outcome.valid = sameBytes(unpacked, input);
        if (!outcome.valid) outcome.error = 'Unpacked data does not match the original';
    } catch (error) {
        outcome.error = `Unpacking failed: ${errorText(error)}`;
    } finally {
        outcome.decompressTime = performance.now() - start;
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
