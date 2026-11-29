/**
 * Shared optimal parser for the ZX0 family (ZX0, ZX0 Classic, ZX1, AMYZ).
 *
 * This is Einar Saukas' ZX0 optimizer (optimize.c) with one parameter: the bit
 * cost of a "new offset" token, given per offset. It returns exactly the same
 * block chain as the straightforward port, only faster:
 *
 * - Literal blocks are kept as plain numbers in typed arrays and are only
 *   turned into objects when something actually links to them. The direct
 *   port allocated one object per (position, offset) mismatch, which is the
 *   vast majority of the inner loop.
 * - Bit costs of the last match / last literal / optimal block are mirrored in
 *   typed arrays so the hot path never dereferences an object.
 * - Elias-gamma bit counts come from a lookup table.
 *
 * Block shape: { bits, index, offset, chain } (offset 0 means literals).
 */

const NO_BLOCK = -2;
const INFINITE_BITS = 0x7fffffff;

/** Table of Elias-gamma bit counts for 0..max (value 0 is costed like 1). */
function buildGammaBits(max) {
    const table = new Uint8Array(max + 1);
    for (let value = 0; value <= max; value += 1) {
        let bits = 1;
        for (let rest = value; rest > 1; rest >>= 1) bits += 2;
        table[value] = bits;
    }
    return table;
}

/**
 * @param {Uint8Array} input data to parse
 * @param {number} skip number of prefix bytes that are not compressed
 * @param {number} offsetLimit largest usable offset
 * @param {Int32Array} newOffsetBits bits of a new-offset token for each offset,
 *        excluding the Elias-gamma of (length - 1)
 * @returns {object|null} last block of the optimal chain
 */
export function optimizeZX(input, skip, offsetLimit, newOffsetBits) {
    const n = input.length;
    const arraySize = Math.min(Math.max(n - 1, 1), offsetLimit) + 1;
    const gammaBits = buildGammaBits(n + 2);

    const lastMatch = new Array(arraySize).fill(null);
    const lastMatchBits = new Int32Array(arraySize);
    const lastMatchIndex = new Int32Array(arraySize).fill(NO_BLOCK);

    // Lazy literal blocks: the object is created on first use. The object in
    // literalBlock[offset] is current only while literalBlockIndex[offset]
    // equals literalIndex[offset], so the hot path never touches the array of
    // objects (no garbage-collector write barrier).
    const literalBlock = new Array(arraySize).fill(null);
    const literalBlockIndex = new Int32Array(arraySize).fill(NO_BLOCK);
    const literalBits = new Int32Array(arraySize);
    const literalIndex = new Int32Array(arraySize).fill(NO_BLOCK);

    const optimal = new Array(n).fill(null);
    const optimalBits = new Int32Array(n);
    const matchLength = new Int32Array(arraySize);
    const bestLength = new Int32Array(n + 2);
    if (n > 2) bestLength[2] = 2;

    lastMatch[1] = { bits: -1, index: skip - 1, offset: 1, chain: null };
    lastMatchBits[1] = -1;
    lastMatchIndex[1] = skip - 1;

    for (let index = skip; index < n; index += 1) {
        // Offsets never exceed the index, except at index 0 where nothing can match.
        const maxOffset = Math.min(Math.max(index, 1), offsetLimit);
        const current = input[index];
        const canMatch = index !== skip && index > 0;
        let bestLengthSize = 2;
        let bestBits = INFINITE_BITS;
        let bestBlock = null;
        let bestLiteralOffset = 0;

        for (let offset = 1; offset <= maxOffset; offset += 1) {
            if (canMatch && current === input[index - offset]) {
                const literalAt = literalIndex[offset];
                if (literalAt !== NO_BLOCK) {
                    let literal;
                    if (literalBlockIndex[offset] === literalAt) {
                        literal = literalBlock[offset];
                    } else {
                        literal = { bits: literalBits[offset], index: literalAt, offset: 0, chain: lastMatch[offset] };
                        literalBlock[offset] = literal;
                        literalBlockIndex[offset] = literalAt;
                    }
                    const bits = literalBits[offset] + 1 + gammaBits[index - literalAt];
                    const block = { bits, index, offset, chain: literal };
                    lastMatch[offset] = block;
                    lastMatchBits[offset] = bits;
                    lastMatchIndex[offset] = index;
                    if (bits < bestBits) {
                        bestBits = bits;
                        bestBlock = block;
                        bestLiteralOffset = 0;
                    }
                }

                const run = ++matchLength[offset];
                if (run > 1) {
                    if (bestLengthSize < run) {
                        let bits = optimalBits[index - bestLength[bestLengthSize]] + gammaBits[bestLength[bestLengthSize] - 1];
                        do {
                            bestLengthSize += 1;
                            const candidate = optimalBits[index - bestLengthSize] + gammaBits[bestLengthSize - 1];
                            if (candidate <= bits) {
                                bestLength[bestLengthSize] = bestLengthSize;
                                bits = candidate;
                            } else {
                                bestLength[bestLengthSize] = bestLength[bestLengthSize - 1];
                            }
                        } while (bestLengthSize < run);
                    }

                    const length = bestLength[run];
                    const previous = optimal[index - length];
                    if (previous !== null) {
                        const bits = optimalBits[index - length] + newOffsetBits[offset] + gammaBits[length - 1];
                        if (lastMatchIndex[offset] !== index || lastMatchBits[offset] > bits) {
                            const block = { bits, index, offset, chain: previous };
                            lastMatch[offset] = block;
                            lastMatchBits[offset] = bits;
                            lastMatchIndex[offset] = index;
                            if (bits < bestBits) {
                                bestBits = bits;
                                bestBlock = block;
                                bestLiteralOffset = 0;
                            }
                        }
                    }
                }
            } else {
                matchLength[offset] = 0;
                const matchIndex = lastMatchIndex[offset];
                if (matchIndex !== NO_BLOCK) {
                    const length = index - matchIndex;
                    const bits = lastMatchBits[offset] + 1 + gammaBits[length] + length * 8;
                    literalBits[offset] = bits;
                    literalIndex[offset] = index;
                    if (bits < bestBits) {
                        bestBits = bits;
                        bestBlock = null;
                        bestLiteralOffset = offset;
                    }
                }
            }
        }

        if (bestLiteralOffset !== 0) {
            bestBlock = { bits: bestBits, index, offset: 0, chain: lastMatch[bestLiteralOffset] };
            literalBlock[bestLiteralOffset] = bestBlock;
            literalBlockIndex[bestLiteralOffset] = index;
        }
        optimal[index] = bestBlock;
        optimalBits[index] = bestBits;
    }

    return optimal[n - 1];
}
