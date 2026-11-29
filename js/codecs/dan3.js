/**
 * DAN3 Compression Codec
 * A JavaScript implementation of the DAN3 compression algorithm
 * Created by Amy Bienvenu (NewColeco) in 2018
 * Modern LZSS variant optimized for ColecoVision and other 8-bit systems
 *
 * SPEED-OPTIMIZED VERSION: Replaced object-based hash chain with typed arrays
 * to improve match-finding performance and reduce garbage collection overhead.
 */

export class DAN3Codec {
    constructor() {
        this.MAX = 256 * 1024;
        this.BIT_GOLOMG_MAX = 7;
        this.MAX_GAMMA = (1 << (this.BIT_GOLOMG_MAX + 1)) - 2;
        this.BIT_OFFSET00 = 0;
        this.BIT_OFFSET0 = 1;
        this.BIT_OFFSET1 = 5;
        this.BIT_OFFSET2 = 8;
        this.BIT_OFFSET_MIN = 9;
        this.BIT_OFFSET_MAX = 16;
        this.BIT_OFFSET_NBR = this.BIT_OFFSET_MAX - this.BIT_OFFSET_MIN + 1;
        this.MAX_OFFSET00 = (1 << this.BIT_OFFSET00);
        this.MAX_OFFSET0 = (1 << this.BIT_OFFSET0) + this.MAX_OFFSET00;
        this.MAX_OFFSET1 = (1 << this.BIT_OFFSET1);
        this.MAX_OFFSET2 = (1 << this.BIT_OFFSET2) + this.MAX_OFFSET1;
        this.MAX_OFFSET = (1 << this.BIT_OFFSET_MAX) + this.MAX_OFFSET2;
        this.RAW_MIN = 1;
        this.RAW_RANGE = (1 << 8);
        this.RAW_MAX = this.RAW_MIN + this.RAW_RANGE - 1;

        this.BIT_OFFSET3 = 0;
        this.MAX_OFFSET3 = 0;
        this.BIT_OFFSET_MAX_ALLOWED = this.BIT_OFFSET_MAX;
        this.BIT_OFFSET_NBR_ALLOWED = this.BIT_OFFSET_NBR;

        this.bVerbose = false;
        this.bFAST = false;
        this.bRLE = true;
        this.bDebug = false;

        // Buffers are allocated on demand (see ensureBuffers) so that merely
        // loading the codec costs nothing.
        this.data_src = null;
        this.index_src = 0;
        this.data_dest = null;
        this.index_dest = 0;
        this.bit_mask = 0;
        this.bit_index = 0;

        this.compressionStats = {};
    }

    read_byte() { return this.data_src[this.index_src++]; }

    read_bit() {
        let bit;
        if (this.bit_mask === 0) {
            this.bit_mask = 128;
            this.bit_index = this.index_src;
            this.index_src++;
        }
        bit = (this.data_src[this.bit_index] & this.bit_mask);
        this.bit_mask >>= 1;
        return (bit !== 0 ? 1 : 0);
    }

    read_golomb_gamma() {
        let value = 0;
        let i, j = 0;
        while (j < this.BIT_GOLOMG_MAX && this.read_bit() === 0) {
            j++;
        }
        if (j < this.BIT_GOLOMG_MAX) {
            value = 1;
            for (i = 0; i <= j; i++) {
                value <<= 1;
                value |= this.read_bit();
            }
        }
        value--;
        return value;
    }

    write_byte(value) { this.data_dest[this.index_dest++] = value & 0xFF; }

    write_bit(value) {
        if (this.bit_mask === 0) {
            this.bit_mask = 128;
            this.bit_index = this.index_dest;
            this.write_byte(0);
        }
        if (value) {
            this.data_dest[this.bit_index] |= this.bit_mask;
        }
        this.bit_mask >>= 1;
    }

    write_bits(value, size) {
        let i, mask = 1;
        for (i = 0; i < size; i++) {
            mask <<= 1;
        }
        while (mask > 1) {
            mask >>= 1;
            this.write_bit(value & mask);
        }
    }

    write_golomb_gamma(value) {
        let i;
        value++;
        for (i = 4; i <= value; i <<= 1) {
            this.write_bit(0);
        }
        while ((i >>= 1) > 0) {
            this.write_bit(value & i);
        }
    }

    write_offset(value, option) {
        value--;
        if (option === 1) {
            if (value >= this.MAX_OFFSET00) {
                this.write_bit(1);
                value -= this.MAX_OFFSET00;
                this.write_bits(value, this.BIT_OFFSET0);
            } else {
                this.write_bit(0);
                this.write_bits(value, this.BIT_OFFSET00);
            }
        } else {
            if (value >= this.MAX_OFFSET2) {
                this.write_bit(1);
                this.write_bit(1);
                value -= this.MAX_OFFSET2;
                this.write_bits(value >> this.BIT_OFFSET2, this.BIT_OFFSET3 - this.BIT_OFFSET2);
                this.write_byte(value & 0xFF);
            } else {
                if (value >= this.MAX_OFFSET1) {
                    this.write_bit(0);
                    value -= this.MAX_OFFSET1;
                    this.write_byte(value & 0xFF);
                } else {
                    this.write_bit(1);
                    this.write_bit(0);
                    this.write_bits(value, this.BIT_OFFSET1);
                }
            }
        }
    }

    write_doublet(length, offset) {
        this.write_bit(0);
        this.write_golomb_gamma(length);
        this.write_offset(offset, length);
    }

    write_end() {
        this.write_bit(0);
        this.write_bits(0, this.BIT_GOLOMG_MAX);
        this.write_bit(0);
    }

    write_literals_length(length) {
        this.write_bit(0);
        this.write_bits(0, this.BIT_GOLOMG_MAX);
        this.write_bit(1);
        length -= this.RAW_MIN;
        this.write_byte(length);
    }

    write_literal(c) {
        this.write_bit(1);
        this.write_byte(c);
    }

    golomb_gamma_bits(value) {
        let bits = 0;
        value++;
        while (value > 1) {
            bits += 2;
            value >>= 1;
        }
        return bits;
    }

    count_bits(offset, len) {
        const bits = 1 + this.golomb_gamma_bits(len);
        if (len === 1) {
            if (this.BIT_OFFSET00 === -1) {
                return bits + this.BIT_OFFSET0;
            } else {
                return bits + 1 + (offset > this.MAX_OFFSET00 ? this.BIT_OFFSET0 : this.BIT_OFFSET00);
            }
        }
        return bits + 1 + (offset > this.MAX_OFFSET2 ?
            1 + this.BIT_OFFSET3 :
            (offset > this.MAX_OFFSET1 ?
                this.BIT_OFFSET2 :
                1 + this.BIT_OFFSET1));
    }

    set_BIT_OFFSET3(i) {
        this.BIT_OFFSET3 = this.BIT_OFFSET_MIN + i;
        this.MAX_OFFSET3 = (1 << this.BIT_OFFSET3) + this.MAX_OFFSET2;
    }

    ensureBuffers() {
        if (this.data_src === null) {
            this.data_src = new Uint8Array(this.MAX);
            this.data_dest = new Uint8Array(this.MAX);
        }
    }

    /**
     * Optimal parse for the 8 offset subsets at once.
     *
     * Same decisions as the reference DAN3 parser, stored in flat typed arrays
     * (entry = position * 8 + subset) instead of one object per position:
     * - `len` needs more than 8 bits: a raw block holds up to 256 bytes, and a
     *   Uint8Array silently turned 256 into 0, which made the encoder loop
     *   forever on incompressible data.
     * - `offset` needs more than 16 bits: the largest DAN3 offset is 65824.
     *
     * Match search: candidates are visited nearest first and, for one length
     * and one subset, a nearer offset never costs more than a farther one.
     * A farther candidate can therefore only matter for lengths longer than
     * anything seen so far, so shorter lengths are skipped. The result is
     * bit-for-bit the one of the exhaustive loop.
     */
    parse(input) {
        const n = input.length;
        const NS = this.BIT_OFFSET_NBR;
        const MAX_GAMMA = this.MAX_GAMMA;
        const MAX_OFFSET1 = this.MAX_OFFSET1;
        const MAX_OFFSET2 = this.MAX_OFFSET2;
        const RAW_HEADER_BITS = 1 + this.BIT_GOLOMG_MAX + 1 + 8;

        const bits = new Uint32Array(n * NS);
        const offsets = new Int32Array(n * NS);
        const lens = new Int32Array(n * NS);
        const heads = new Int32Array(65536).fill(-1);
        const prev = new Int32Array(n);

        const gammaBits = new Uint8Array(MAX_GAMMA + 2);
        for (let len = 1; len <= MAX_GAMMA + 1; len++) gammaBits[len] = this.golomb_gamma_bits(len);

        // Bits of a far offset per subset, and the largest offset each subset reaches.
        const farBits = new Int32Array(NS);
        const maxOffset3 = new Int32Array(NS);
        for (let subset = 0; subset < NS; subset++) {
            farBits[subset] = 1 + this.BIT_OFFSET_MIN + subset;
            maxOffset3[subset] = (1 << (this.BIT_OFFSET_MIN + subset)) + MAX_OFFSET2;
        }

        for (let subset = 0; subset < NS; subset++) {
            bits[subset] = 8;
            lens[subset] = 1;
        }

        for (let pos = 1; pos < n; pos++) {
            const base = pos * NS;

            // Single literal.
            for (let subset = 0; subset < NS; subset++) {
                bits[base + subset] = bits[base - NS + subset] + 1 + 8;
                offsets[base + subset] = 0;
                lens[base + subset] = 1;
            }

            // Raw block of 2..256 literals, longest first.
            if (this.bRLE) {
                const longest = Math.min(this.RAW_MAX, pos);
                for (let len = longest; len > 1; len--) {
                    const from = (pos - len) * NS;
                    const extra = RAW_HEADER_BITS + len * 8;
                    for (let subset = 0; subset < NS; subset++) {
                        const cost = bits[from + subset] + extra;
                        if (bits[base + subset] > cost) {
                            bits[base + subset] = cost;
                            offsets[base + subset] = 0;
                            lens[base + subset] = len;
                        }
                    }
                }
            }

            // One-byte match at offset 1..3.
            const nearest = Math.min(this.MAX_OFFSET0, pos);
            for (let offset = 1; offset <= nearest; offset++) {
                if (input[pos] !== input[pos - offset]) continue;
                const extra = 1 + gammaBits[1] + 1 + (offset > this.MAX_OFFSET00 ? this.BIT_OFFSET0 : this.BIT_OFFSET00);
                for (let subset = 0; subset < NS; subset++) {
                    const cost = bits[base - NS + subset] + extra;
                    if (bits[base + subset] > cost) {
                        bits[base + subset] = cost;
                        offsets[base + subset] = offset;
                        lens[base + subset] = 1;
                    }
                }
            }

            // Longer matches through the 2-byte hash chain, nearest first.
            const hash = (input[pos - 1] << 8) | input[pos];
            const oldest = pos > this.MAX_OFFSET ? pos - this.MAX_OFFSET : 0;
            let bestLen = 1;
            for (let candidate = heads[hash]; candidate !== -1 && candidate > oldest; candidate = prev[candidate]) {
                if (bestLen >= MAX_GAMMA) break;
                // Length L + 1 needs candidate >= L, so candidate + 1 is the ceiling.
                if (candidate + 1 <= bestLen) continue;
                const offset = pos - candidate;

                // Cheap rejection: the byte that would make this match longer than bestLen.
                if (bestLen >= 2) {
                    if (input[pos - bestLen] !== input[candidate - bestLen]) continue;
                    let same = 2;
                    while (same < bestLen && input[pos - same] === input[candidate - same]) same++;
                    if (same < bestLen) continue;
                }

                let matched = bestLen < 2 ? 2 : bestLen + 1;
                while (matched < MAX_GAMMA && candidate >= matched && input[pos - matched] === input[candidate - matched]) matched++;

                const firstSubset = offset > MAX_OFFSET2 ? this.firstSubsetFor(offset, maxOffset3) : 0;
                for (let len = bestLen + 1; len <= matched; len++) {
                    const from = (pos - len) * NS;
                    const tokenBits = 1 + gammaBits[len] + 1;
                    for (let subset = firstSubset; subset < NS; subset++) {
                        const offsetBits = offset > MAX_OFFSET2 ? farBits[subset] : (offset > MAX_OFFSET1 ? this.BIT_OFFSET2 : 1 + this.BIT_OFFSET1);
                        const cost = bits[from + subset] + tokenBits + offsetBits;
                        if (bits[base + subset] > cost) {
                            bits[base + subset] = cost;
                            offsets[base + subset] = offset;
                            lens[base + subset] = len;
                        }
                    }
                }
                bestLen = matched;
            }

            prev[pos] = heads[hash];
            heads[hash] = pos;
        }

        return { bits, offsets, lens };
    }

    /** Smallest subset whose far-offset range contains `offset`. */
    firstSubsetFor(offset, maxOffset3) {
        let subset = 0;
        while (subset < maxOffset3.length && offset > maxOffset3[subset]) subset++;
        return subset;
    }

    write_lz(input, subset, offsets, lens) {
        const n = input.length;
        const NS = this.BIT_OFFSET_NBR;

        // Keep only the tokens that are on the chosen path.
        const tokenAt = new Uint8Array(n);
        for (let i = n - 1; i >= 1;) {
            tokenAt[i] = 1;
            i -= lens[i * NS + subset];
        }

        this.index_dest = 0;
        this.bit_mask = 0;
        this.write_bits(0xFE, subset + 1);
        this.write_byte(input[0]);

        this.compressionStats = { literalCount: 0, rleCount: 0, matchCount: 0, bestSubset: subset };

        for (let i = 1; i < n; i++) {
            if (tokenAt[i] === 0) continue;
            const len = lens[i * NS + subset];
            const offset = offsets[i * NS + subset];
            const start = i - len + 1;
            if (offset === 0) {
                if (len === 1) {
                    this.write_literal(input[start]);
                    this.compressionStats.literalCount++;
                } else {
                    this.write_literals_length(len);
                    for (let j = 0; j < len; j++) this.write_byte(input[start + j]);
                    this.compressionStats.rleCount++;
                }
            } else {
                this.write_doublet(len, offset);
                this.compressionStats.matchCount++;
            }
        }
        this.write_end();
    }

    async compress(inputData, options = {}) {
        const input = inputData instanceof Uint8Array ? inputData : new Uint8Array(inputData);
        if (input.length > this.MAX) {
            throw new Error(`Input too large: ${input.length} bytes > ${this.MAX} bytes.`);
        }
        if (input.length === 0) return new Uint8Array(0);

        const n = input.length;
        const NS = this.BIT_OFFSET_NBR;
        const { bits, offsets, lens } = this.parse(input);

        let bestSubset = 0;
        let bitsMinimum = bits[(n - 1) * NS];
        for (let subset = 1; subset < NS; subset++) {
            const candidate = bits[(n - 1) * NS + subset];
            if (candidate < bitsMinimum) {
                bitsMinimum = candidate;
                bestSubset = subset;
            }
        }

        // Worst case is a little over one byte per input byte.
        const savedDest = this.data_dest;
        this.data_dest = new Uint8Array(n + (n >> 3) + 64);
        this.set_BIT_OFFSET3(bestSubset);
        this.write_lz(input, bestSubset, offsets, lens);
        const result = this.data_dest.slice(0, this.index_dest);
        this.data_dest = savedDest;
        return result;
    }

    async decompress(compressedData, options = {}) {
        if (compressedData.length === 0) return new Uint8Array(0);
        if (compressedData.length >= this.MAX) {
            throw new Error(`DAN3 stream too large: ${compressedData.length} bytes.`);
        }
        this.ensureBuffers();
        this.index_src = 0;
        this.index_dest = 0;
        this.bit_mask = 0;
        this.bit_index = 0;

        this.data_src.fill(0);
        this.data_src.set(compressedData);
        const old_index_src = compressedData.length;

        let subset = 0;
        while (this.read_bit() !== 0) {
            subset++;
        }

        this.write_byte(this.read_byte());

        while (this.index_src <= old_index_src) {
            if (this.read_bit()) {
                this.write_byte(this.read_byte());
            } else {
                const len = this.read_golomb_gamma();
                if (len === -1) {
                    if (this.read_bit() === 0) {
                        break;
                    } else {
                        const rleLen = this.read_byte() + 1;
                        for (let i = 0; i < rleLen; i++) {
                            this.write_byte(this.read_byte());
                        }
                    }
                } else {
                    let offset = 0;
                    if (len === 1) {
                        if (this.read_bit()) {
                            offset = this.read_bit() + 1;
                        }
                    } else {
                        if (!this.read_bit()) {
                            offset = this.read_byte() + 32;
                        } else {
                            if (this.read_bit()) {
                                for (let i = 0; i < subset + this.BIT_OFFSET_MIN - 8; i++) {
                                    offset <<= 1;
                                    offset |= this.read_bit();
                                }
                                offset <<= 8;
                                offset |= this.read_byte();
                                offset += 256 + 32;
                            } else {
                                for (let i = 0; i < 5; i++) {
                                    offset <<= 1;
                                    offset |= this.read_bit();
                                }
                            }
                        }
                    }

                    for (let i = 0; i < len; i++) {
                        this.data_dest[this.index_dest + i] = this.data_dest[this.index_dest - offset - 1 + i];
                    }
                    this.index_dest += len;
                }
            }
        }

        if (this.index_dest > this.MAX) {
            throw new Error(`DAN3 output exceeds ${this.MAX} bytes.`);
        }
        return new Uint8Array(this.data_dest.slice(0, this.index_dest));
    }

    getCompressionStats() {
        return this.compressionStats;
    }
}