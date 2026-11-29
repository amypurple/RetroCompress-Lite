/**
 * ZX7 Compression Codec
 * Created by Einar Saukas in 2012
 * "Optimal" LZ77/LZSS compression for Z80 platforms
 * Achieves excellent compression ratios with reasonable decompression speed
 */

export class ZX7Codec {
    constructor() {
        this.MAX_LEN = 65536;
        this.BIT_OFFSET1 = 7;
        this.BIT_OFFSET2 = 11;
        this.MAX_OFFSET1 = 128;
        this.MAX_OFFSET2 = this.MAX_OFFSET1 + 2048;
        // Largest output the decoder will produce before giving up on a stream.
        this.MAX_OUTPUT = 4 * 1024 * 1024;

        this.dataDest = null;
        this.indexDest = 0;
        this.bitMask = 0;
        this.bitIndex = 0;
    }

    _writeByte(value) {
        this.dataDest[this.indexDest++] = value & 0xFF;
    }

    _writeBit(value) {
        if (this.bitMask === 0) {
            this.bitMask = 128;
            this.bitIndex = this.indexDest;
            this._writeByte(0);
        }
        if (value) {
            this.dataDest[this.bitIndex] |= this.bitMask;
        }
        this.bitMask >>= 1;
    }

    _writeBits(value, size) {
        let mask = 1;
        for (let i = 0; i < size; i++) {
            mask <<= 1;
        }
        while (mask > 1) {
            mask >>= 1;
            this._writeBit(value & mask);
        }
    }

    _writeEliasGamma(value) {
        let i;
        for (i = 2; i <= value; i <<= 1) {
            this._writeBit(0);
        }
        while ((i >>= 1) > 0) {
            this._writeBit(value & i);
        }
    }

    _writeOffset(offset) {
        offset--;
        if (offset >= this.MAX_OFFSET1) {
            offset -= this.MAX_OFFSET1;
            const high = Math.floor(offset / this.MAX_OFFSET1);
            const low = offset % this.MAX_OFFSET1;
            this._writeByte(low | 0x80);
            this._writeBits(high, 4);
        } else {
            this._writeByte(offset);
        }
    }

    _writeDoublet(length, offset) {
        this._writeBit(1);
        this._writeEliasGamma(length - 1);
        this._writeOffset(offset);
    }

    _writeEnd() {
        this._writeBit(1);
        this._writeBits(0, 16);
        this._writeBit(1);
    }

    _writeLiteral(c) {
        this._writeBit(0);
        this._writeByte(c);
    }

    _eliasGammaBits(value) {
        let bits = 1;
        while (value > 1) {
            bits += 2;
            value >>= 1;
        }
        return bits;
    }

    _countBits(offset, len) {
        const bits = 1 + this._eliasGammaBits(len - 1);
        return bits + 1 + (offset > this.MAX_OFFSET1 ? this.BIT_OFFSET2 : this.BIT_OFFSET1);
    }

    /**
     * Optimal parse, same decisions as the reference ZX7 optimizer.
     *
     * Candidates are visited nearest first and only lengths longer than the
     * best so far are costed, as in the reference. A candidate that cannot
     * beat the best length is now rejected with one or two byte compares
     * instead of re-walking the whole match, which removes the
     * O(n * window * length) behaviour on long runs.
     */
    _parse(input) {
        const n = input.length;
        const bits = new Int32Array(n);
        const offsets = new Int32Array(n);
        const lens = new Int32Array(n);
        const heads = new Int32Array(65536).fill(-1);
        const prev = new Int32Array(n);
        const MAX_LEN = this.MAX_LEN;
        const MAX_OFFSET1 = this.MAX_OFFSET1;
        const MAX_OFFSET2 = this.MAX_OFFSET2;

        // gamma[len] = bits of the Elias-gamma code of (len - 1)
        const gamma = new Uint8Array(n + 2);
        for (let len = 2; len < gamma.length; len++) gamma[len] = this._eliasGammaBits(len - 1);

        bits[0] = 8;
        lens[0] = 1;

        for (let i = 1; i < n; i++) {
            let best = bits[i - 1] + 1 + 8;
            let bestOffset = 0;
            let bestLength = 1;

            const key = (input[i - 1] << 8) | input[i];
            let longest = 1;
            for (let pos = heads[key]; pos !== -1 && longest < MAX_LEN; pos = prev[pos]) {
                const offset = i - pos;
                if (offset > MAX_OFFSET2) break;
                // A match ending at i with this offset is at most pos + 1 bytes long.
                if (pos + 1 <= longest) continue;

                if (longest >= 2) {
                    if (input[i - longest] !== input[pos - longest]) continue;
                    let same = 2;
                    while (same < longest && input[i - same] === input[pos - same]) same++;
                    if (same < longest) continue;
                }

                let matched = longest < 2 ? 2 : longest + 1;
                while (matched < MAX_LEN && pos >= matched && input[i - matched] === input[pos - matched]) matched++;

                const offsetBits = 1 + 1 + (offset > MAX_OFFSET1 ? this.BIT_OFFSET2 : this.BIT_OFFSET1);
                for (let len = longest + 1; len <= matched; len++) {
                    const cost = bits[i - len] + gamma[len] + offsetBits;
                    if (best > cost) {
                        best = cost;
                        bestOffset = offset;
                        bestLength = len;
                    }
                }
                longest = matched;
            }

            prev[i] = heads[key];
            heads[key] = i;
            bits[i] = best;
            offsets[i] = bestOffset;
            lens[i] = bestLength;
        }

        return { offsets, lens };
    }

    async compress(data, options = {}) {
        if (data.length === 0) return new Uint8Array([]);

        const input = data instanceof Uint8Array ? data : new Uint8Array(data);
        const n = input.length;
        const { offsets, lens } = this._parse(input);

        // Keep only the tokens that are on the chosen path.
        const tokenAt = new Uint8Array(n);
        for (let i = n - 1; i >= 1;) {
            tokenAt[i] = 1;
            i -= lens[i];
        }

        this.dataDest = new Uint8Array(n + (n >> 3) + 64);
        this.indexDest = 0;
        this.bitMask = 0;
        this.bitIndex = 0;

        this._writeByte(input[0]);
        for (let i = 1; i < n; i++) {
            if (tokenAt[i] === 0) continue;
            if (offsets[i] === 0) {
                this._writeLiteral(input[i]);
            } else {
                this._writeDoublet(lens[i], offsets[i]);
            }
        }
        this._writeEnd();

        const result = this.dataDest.slice(0, this.indexDest);
        this.dataDest = null;
        return result;
    }

    async decompress(compressedData, options = {}) {
        if (compressedData.length === 0) return new Uint8Array([]);

        let inputIndex = 0;
        let regA = 128;
        let flagCarry = 0;
        const output = [];

        const readByte = () => {
            if (inputIndex >= compressedData.length) {
                throw new Error('Unexpected end of input');
            }
            return compressedData[inputIndex++];
        };

        const updateFlags = () => {
            flagCarry = ((regA & 0x100) === 0 ? 0 : 1);
            regA = regA & 0xFF;
            return (regA === 0);
        };

        const sla = () => {
            regA = regA << 1;
            return updateFlags();
        };

        const readBit = () => {
            const flagZero = sla();
            if (flagZero) {
                regA = readByte();
                sla();
                regA |= 1;
            }
            return flagCarry;
        };

        const readEliasGamma = () => {
            let counter = 0;
            let eliasGamma = 1;
            flagCarry = 0;

            while (flagCarry === 0) {
                readBit();
                counter++;
                if (counter === 17) break;
            }

            if (counter < 17) {
                for (let i = 1; i < counter; i++) {
                    readBit();
                    eliasGamma <<= 1;
                    if (flagCarry) eliasGamma |= 1;
                }
            } else {
                eliasGamma = 0;
            }

            return eliasGamma;
        };

        const readOffset = () => {
            let offsetHi = 0;
            const offsetLow = readByte();

            if (offsetLow > 127) {
                for (let i = 0; i < 4; i++) {
                    readBit();
                    offsetHi <<= 1;
                    if (flagCarry) offsetHi |= 1;
                }
                return (offsetHi << 7) + (offsetLow & 0x7F) + this.MAX_OFFSET1 + 1;
            } else {
                return offsetLow + 1;
            }
        };

        output.push(readByte());

        while (inputIndex < compressedData.length) {
            const tokenType = readBit();

            if (tokenType === 0) {
                output.push(readByte());
            } else {
                const matchLength = readEliasGamma();
                if (matchLength === 0) break;

                const length = matchLength + 1;
                const offset = readOffset();

                if (offset > output.length) {
                    throw new Error(`Invalid offset: ${offset} > ${output.length}`);
                }
                if (output.length + length > this.MAX_OUTPUT) {
                    throw new Error('ZX7 output exceeds the size limit');
                }

                for (let i = 0; i < length; i++) {
                    const sourceIndex = output.length - offset;
                    output.push(output[sourceIndex]);
                }
            }
        }

        return new Uint8Array(output);
    }
}