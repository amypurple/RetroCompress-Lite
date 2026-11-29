/**
 * A highly simplified JavaScript class for optimal LZF compression using the
 * standard relative offset mode.
 */
export class LZFCodec {
    constructor() {
        this.END_MARKER = 0xFF;
        this.MAX_OFFSET = 7936;
        this.MIN_MATCH = 3;
        this.MAX_LENGTH = 256;
        // Largest output the decoder will produce before giving up on a stream.
        this.MAX_OUTPUT = 4 * 1024 * 1024;
    }

    /**
     * Calculates the byte cost of a literal sequence.
     * @param {number} length The length of the literal sequence.
     * @returns {number} The cost in bytes.
     */
    literalCost(length) {
        return 1 + length;
    }

    /**
     * Calculates the byte cost of a match.
     * @param {number} length The length of the match.
     * @returns {number} The cost in bytes.
     */
    matchCost(length) {
        return length <= 8 ? 2 : 3;
    }

    /**
     * Compresses data with an optimal parse (dynamic programming on byte cost).
     *
     * A match costs 2 bytes for lengths 3..8 and 3 bytes for longer ones,
     * whatever its offset. So at each position only the longest match in the
     * window matters, and every length up to it is a valid choice.
     * The previous version only tried the full length of each candidate and
     * scanned the whole window byte by byte; this one is never larger and is
     * much faster.
     *
     * @param {Uint8Array} input The raw data to compress.
     * @returns {Uint8Array} The compressed data.
     */
    compress(input) {
        if (!(input instanceof Uint8Array)) input = new Uint8Array(input);
        const n = input.length;
        const UNREACHED = 0x7fffffff;
        const cost = new Int32Array(n + 1).fill(UNREACHED);
        const from = new Int32Array(n + 1);        // start position of the token ending here
        const matchOffset = new Int32Array(n + 1); // 0 for a literal run
        cost[0] = 0;

        // previous[i] = closest earlier position starting with the same two bytes
        const previous = new Int32Array(n).fill(-1);
        const heads = new Int32Array(65536).fill(-1);

        for (let i = 0; i < n; i++) {
            const here = cost[i];

            // Option 1: a literal run of 1..32 bytes.
            const maxRun = Math.min(32, n - i);
            for (let len = 1; len <= maxRun; len++) {
                if (here + 1 + len < cost[i + len]) {
                    cost[i + len] = here + 1 + len;
                    from[i + len] = i;
                    matchOffset[i + len] = 0;
                }
            }

            // Option 2: the longest match in the window, at every usable length.
            const maxLen = Math.min(this.MAX_LENGTH, n - i);
            if (maxLen >= this.MIN_MATCH) {
                const key = (input[i] << 8) | input[i + 1];
                let longest = this.MIN_MATCH - 1;
                let offset = 0;
                for (let p = heads[key]; p !== -1 && longest < maxLen; p = previous[p]) {
                    if (i - p > this.MAX_OFFSET) break;
                    if (input[p + longest] !== input[i + longest]) continue;
                    let len = 2;
                    while (len < maxLen && input[p + len] === input[i + len]) len++;
                    if (len > longest) {
                        longest = len;
                        offset = i - p;
                    }
                }
                if (offset !== 0) {
                    for (let len = this.MIN_MATCH; len <= longest; len++) {
                        const candidate = here + (len <= 8 ? 2 : 3);
                        if (candidate < cost[i + len]) {
                            cost[i + len] = candidate;
                            from[i + len] = i;
                            matchOffset[i + len] = offset;
                        }
                    }
                }
                previous[i] = heads[key];
                heads[key] = i;
            }
        }

        // Walk the path backwards, then emit it forwards.
        const ends = [];
        for (let pos = n; pos > 0; pos = from[pos]) ends.push(pos);
        ends.reverse();

        const output = [];
        for (const end of ends) {
            const start = from[end];
            const length = end - start;
            if (matchOffset[end] === 0) {
                output.push(length - 1);
                for (let i = start; i < end; i++) output.push(input[i]);
            } else {
                const storedOffset = matchOffset[end] - 1; // Relative offset encoding
                if (length <= 8) { // Short match: LLLPPPPP PPPPPPPP
                    output.push(((length - 2) << 5) | ((storedOffset >> 8) & 0x1F), storedOffset & 0xFF);
                } else { // Long match: 111PPPPP LLLLLLLL PPPPPPPP
                    output.push(0xE0 | ((storedOffset >> 8) & 0x1F), length - 9, storedOffset & 0xFF);
                }
            }
        }
        output.push(this.END_MARKER);
        return new Uint8Array(output);
    }

    /**
     * Decompresses LZF data.
     * @param {Uint8Array} input The compressed data.
     * @returns {Uint8Array} The decompressed (original) data.
     */
    decompress(input) {
        if (!(input instanceof Uint8Array)) input = new Uint8Array(input);
        const output = [];
        let pos = 0;

        const copy = (storedOffset, len) => {
            const copyPos = output.length - (storedOffset + 1);
            if (copyPos < 0) throw new Error('Invalid LZF back-reference');
            if (output.length + len > this.MAX_OUTPUT) throw new Error('LZF output exceeds the size limit');
            for (let i = 0; i < len; i++) output.push(output[copyPos + i]);
        };

        while (pos < input.length && input[pos] !== this.END_MARKER) {
            const byte = input[pos++];
            const control = byte >> 5;

            if (control === 0) { // Literal copy: 000LLLLL -> length is LLLLL + 1
                const len = (byte & 0x1F) + 1;
                if (pos + len > input.length) throw new Error('Truncated LZF stream');
                for (let i = 0; i < len; i++) output.push(input[pos++]);
            } else if (control === 7) { // Long match: 111PPPPP LLLLLLLL PPPPPPPP
                if (pos + 2 > input.length) throw new Error('Truncated LZF stream');
                const len = input[pos++] + 9;
                copy(((byte & 0x1F) << 8) | input[pos++], len);
            } else { // Short match: LLLPPPPP PPPPPPPP
                if (pos + 1 > input.length) throw new Error('Truncated LZF stream');
                copy(((byte & 0x1F) << 8) | input[pos++], control + 2);
            }
        }
        return new Uint8Array(output);
    }
}
