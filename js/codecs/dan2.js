/**
 * DAN2 Decompression Codec (JavaScript)
 * -------------------------------------
 * Decoder ported from src/vendor/dan2.c (BETA-20170106).
 *
 * DAN2 is a DAN1-derived LZ stream with a small leading bit header that selects
 * the number of high-offset bits, from 10 to 16. The encoder follows the DAN2 C
 * optimal parser and intentionally omits DAN1's removed RLE literal block mode.
 */

export class DAN2Codec {
  constructor(maxSize = 512 * 1024) {
    this.MAX = maxSize;

    this.BIT_OFFSET1 = 1;
    this.BIT_OFFSET2 = 4;
    this.BIT_OFFSET3 = 8;
    this.BIT_OFFSET4_MIN = 10;
    this.BIT_OFFSET4_MAX = 16;
    this.MAX_LEN = (1 << 16) - 1;

    this.MAX_OFFSET1 = 1 << this.BIT_OFFSET1;
    this.MAX_OFFSET2 = this.MAX_OFFSET1 + (1 << this.BIT_OFFSET2);
    this.MAX_OFFSET3 = this.MAX_OFFSET2 + (1 << this.BIT_OFFSET3);

    // Buffers are sized per call, so loading the codec costs nothing.
    this.data_src = null;
    this.data_dest = null;
    this.index_src = 0;
    this.index_dest = 0;
    this.bit_mask = 0;
    this.bit_index = 0;

    this._setMaxOffsetBits(this.BIT_OFFSET4_MIN + 1);
  }

  _setMaxOffsetBits(bits) {
    const bounded = Math.max(this.BIT_OFFSET4_MIN, Math.min(this.BIT_OFFSET4_MAX, bits | 0));
    this.BIT_OFFSET4 = bounded;
    this.MAX_OFFSET4 = this.MAX_OFFSET3 + (1 << this.BIT_OFFSET4);
    return bounded;
  }

  _resetReader() {
    this.bit_mask = 0;
    this.bit_index = 0;
  }

  _resetWriter() {
    this.index_dest = 0;
    this.bit_mask = 0;
    this.bit_index = 0;
  }

  _readByte() {
    if (this.index_src >= this.sourceLength) throw new Error("DAN2 decode error: unexpected end of input");
    return this.data_src[this.index_src++] & 0xFF;
  }

  _writeByte(value) {
    if (this.index_dest >= this.data_dest.length) throw new Error("DAN2 decode error: output exceeds buffer");
    this.data_dest[this.index_dest++] = value & 0xFF;
  }

  _writeBit(bit) {
    if (this.bit_mask === 0) {
      this.bit_mask = 128;
      this.bit_index = this.index_dest;
      this._writeByte(0);
    }
    if (bit) this.data_dest[this.bit_index] |= this.bit_mask;
    this.bit_mask >>= 1;
  }

  _writeBits(value, bits) {
    let mask = 1;
    for (let i = 0; i < bits; i += 1) mask <<= 1;
    while (mask > 1) {
      mask >>= 1;
      this._writeBit(value & mask);
    }
  }

  _writeEliasGamma(value) {
    let i;
    for (i = 2; i <= value; i <<= 1) this._writeBit(0);
    while ((i >>= 1) > 0) this._writeBit(value & i);
  }

  _writeOffset(offset, option) {
    let value = offset - 1;
    if (value >= this.MAX_OFFSET3) {
      this._writeBit(1);
      value -= this.MAX_OFFSET3;
      this._writeBits(value >> 8, this.BIT_OFFSET4 - 8);
      this._writeByte(value & 0xFF);
    } else if (value >= this.MAX_OFFSET2) {
      if (option > 2) this._writeBit(0);
      this._writeBit(1);
      this._writeByte((value - this.MAX_OFFSET2) & 0xFF);
    } else if (value >= this.MAX_OFFSET1) {
      if (option > 2) this._writeBit(0);
      if (option > 1) this._writeBit(0);
      this._writeBit(1);
      this._writeBits(value - this.MAX_OFFSET1, this.BIT_OFFSET2);
    } else {
      if (option > 2) this._writeBit(0);
      if (option > 1) this._writeBit(0);
      this._writeBit(0);
      this._writeBits(value, this.BIT_OFFSET1);
    }
  }

  _writeDoublet(length, offset) {
    this._writeBit(0);
    this._writeEliasGamma(length);
    this._writeOffset(offset, length);
  }

  _writeLiteral(value) {
    this._writeBit(1);
    this._writeByte(value);
  }

  _writeEnd() {
    this._writeBit(0);
    this._writeBits(0, 16);
    // DAN2 length 0 is detected after 17 zero bits in the decoder; this
    // padding makes streams self-contained when the marker lands on EOF.
    this._writeBit(0);
  }

  _readBit(allowEofPadding = false) {
    if (this.bit_mask === 0) {
      this.bit_mask = 128;
      this.bit_index = this.index_src;
      if (this.index_src >= this.sourceLength) {
        if (!allowEofPadding) throw new Error("DAN2 decode error: unexpected end of input");
        this.bit_mask >>= 1;
        return 0;
      }
      this._readByte();
    }
    const bit = (this.data_src[this.bit_index] & this.bit_mask) ? 1 : 0;
    this.bit_mask >>= 1;
    return bit;
  }

  _readBits(bits) {
    let value = 0;
    for (let i = 0; i < bits; i += 1) value = (value << 1) | this._readBit();
    return value;
  }

  _readEliasGamma() {
    let counter = 0;
    while (counter < 17) {
      counter += 1;
      if (this._readBit(true) === 1) break;
    }
    if (counter >= 17) return 0;

    let value = 1;
    for (let i = 1; i < counter; i += 1) value = (value << 1) | this._readBit();
    return value;
  }

  _readOffset(option) {
    if (option > 2 && this._readBit() === 1) {
      const offsetHi = this._readBits(this.BIT_OFFSET4 - 8);
      return (offsetHi << 8) + this._readByte() + this.MAX_OFFSET3;
    }
    if (option > 1 && this._readBit() === 1) return this._readByte() + this.MAX_OFFSET2;
    if (this._readBit() === 1) return this._readBits(4) + this.MAX_OFFSET1;
    return this._readBit() ? 1 : 0;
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
    const bits = 1 + this._eliasGammaBits(len);
    if (len === 1) return bits + 1 + (offset > this.MAX_OFFSET1 ? this.BIT_OFFSET2 : this.BIT_OFFSET1);
    if (len === 2) return bits + 1 + (offset > this.MAX_OFFSET2 ? this.BIT_OFFSET3 : 1 + (offset > this.MAX_OFFSET1 ? this.BIT_OFFSET2 : this.BIT_OFFSET1));
    return bits + 1 + (offset > this.MAX_OFFSET3 ? this.BIT_OFFSET4 : 1 + (offset > this.MAX_OFFSET2 ? this.BIT_OFFSET3 : 1 + (offset > this.MAX_OFFSET1 ? this.BIT_OFFSET2 : this.BIT_OFFSET1)));
  }

  /**
   * Optimal parse for the current BIT_OFFSET4.
   *
   * Same decisions as the DAN2 C parser. Candidates are visited nearest
   * first and only lengths longer than the best so far are costed, exactly as
   * before; what changed is that a candidate which cannot beat the best
   * length is rejected with one or two byte compares instead of re-walking
   * the whole match. Long runs used to cost O(n * window * length).
   */
  _parse(input) {
    const n = input.length;
    const bits = new Int32Array(n);
    const offsets = new Int32Array(n);
    const lens = new Int32Array(n);
    const heads = new Int32Array(65536).fill(-1);
    const prev = new Int32Array(n);
    const MAX_OFFSET3 = this.MAX_OFFSET3;
    const MAX_OFFSET4 = this.MAX_OFFSET4;
    const MAX_LEN = this.MAX_LEN;

    const gamma = new Uint8Array(Math.min(n, MAX_LEN) + 2);
    for (let value = 1; value < gamma.length; value += 1) gamma[value] = this._eliasGammaBits(value);

    bits[0] = 8;
    lens[0] = 1;

    for (let i = 1; i < n; i += 1) {
      let best = bits[i - 1] + 1 + 8;
      let bestOffset = 0;
      let bestLength = 1;

      const limit1 = Math.min(this.MAX_OFFSET2, i);
      for (let k = 1; k <= limit1; k += 1) {
        if (input[i] === input[i - k]) {
          const cost = bits[i - 1] + this._countBits(k, 1);
          if (cost < best) {
            best = cost;
            bestOffset = k;
          }
          break;
        }
      }

      const key = (input[i - 1] << 8) | input[i];
      let longest = 1;
      for (let pos = heads[key]; pos !== -1 && longest < MAX_LEN; pos = prev[pos]) {
        const offset = i - pos;
        if (offset > MAX_OFFSET4) break;
        // A match ending at i with this offset is at most pos + 1 bytes long.
        if (pos + 1 <= longest) continue;

        if (longest >= 2) {
          if (input[i - longest] !== input[pos - longest]) continue;
          let same = 2;
          while (same < longest && input[i - same] === input[pos - same]) same += 1;
          if (same < longest) continue;
        }

        let matched = longest < 2 ? 2 : longest + 1;
        while (matched < MAX_LEN && pos >= matched && input[i - matched] === input[pos - matched]) matched += 1;

        const far = offset > MAX_OFFSET3;
        const farBits = this.BIT_OFFSET4;
        const nearBits = far ? 0 : this._countBits(offset, 3) - 1 - gamma[3];
        for (let len = longest + 1; len <= matched; len += 1) {
          if (len === 2) {
            if (far) continue; // two-byte matches cannot use a far offset
            longest = 2;
            const cost = bits[i - 2] + this._countBits(offset, 2);
            if (best > cost) {
              best = cost;
              bestOffset = offset;
              bestLength = 2;
            }
            continue;
          }
          longest = len;
          const cost = bits[i - len] + 1 + gamma[len] + (far ? 1 + farBits : nearBits);
          if (best > cost) {
            best = cost;
            bestOffset = offset;
            bestLength = len;
          }
        }
      }

      prev[i] = heads[key];
      heads[key] = i;
      bits[i] = best;
      offsets[i] = bestOffset;
      lens[i] = bestLength;
    }

    return { offsets, lens };
  }

  _writeLZStream(input, offsets, lens) {
    const n = input.length;
    // Keep only the tokens that are on the chosen path.
    const tokenAt = new Uint8Array(n);
    for (let i = n - 1; i >= 1;) {
      tokenAt[i] = 1;
      i -= lens[i];
    }

    this.data_dest = new Uint8Array(n + (n >> 3) + 64);
    this._resetWriter();
    for (let bits = this.BIT_OFFSET4_MIN; bits < this.BIT_OFFSET4; bits += 1) this._writeBit(1);
    this._writeBit(0);
    this._writeByte(input[0]);

    for (let i = 1; i < n; i += 1) {
      if (tokenAt[i] === 0) continue;
      if (offsets[i] === 0) this._writeLiteral(input[i]);
      else this._writeDoublet(lens[i], offsets[i]);
    }

    this._writeEnd();
    const result = this.data_dest.slice(0, this.index_dest);
    this.data_dest = null;
    return result;
  }

  _compressWith(input, maxOffsetBits) {
    this._setMaxOffsetBits(maxOffsetBits);
    const { offsets, lens } = this._parse(input);
    return this._writeLZStream(input, offsets, lens);
  }

  /**
   * options.maxOffsetBits (10..16) forces one high-offset width.
   * Without it, the classic 11-bit stream is produced and every other width
   * the format allows is tried too; a different width is used only when it
   * is strictly smaller. The width is part of the DAN2 header, so any DAN2
   * decoder reads the result.
   */
  async compress(inputData, options = {}) {
    if (!(inputData instanceof Uint8Array)) inputData = new Uint8Array(inputData);
    if (inputData.length === 0) return new Uint8Array(0);
    if (inputData.length > this.MAX) throw new Error(`DAN2 encode error: input exceeds ${this.MAX} bytes`);

    const classicBits = this.BIT_OFFSET4_MIN + 1;
    if (options.maxOffsetBits !== undefined && options.maxOffsetBits !== null) {
      return this._compressWith(inputData, options.maxOffsetBits);
    }

    let best = this._compressWith(inputData, classicBits);
    for (let bits = this.BIT_OFFSET4_MIN; bits <= this.BIT_OFFSET4_MAX; bits += 1) {
      if (bits === classicBits) continue;
      // A wider window only helps once the data is longer than the narrower one.
      if (bits > classicBits && inputData.length <= this.MAX_OFFSET3 + (1 << (bits - 1))) break;
      const candidate = this._compressWith(inputData, bits);
      if (candidate.length < best.length) best = candidate;
    }
    return best;
  }

  async decompress(compressed) {
    if (!(compressed instanceof Uint8Array)) compressed = new Uint8Array(compressed);
    if (compressed.length === 0) return new Uint8Array(0);
    if (compressed.length > this.MAX) throw new Error(`DAN2 decode error: input exceeds ${this.MAX} bytes`);

    this.data_src = compressed;
    // The decode buffer is created once and reused; allocating it on every
    // call dominated the unpack time of small files.
    if (this.decodeBuffer === undefined) this.decodeBuffer = new Uint8Array(this.MAX * 2);
    this.data_dest = this.decodeBuffer;
    this.index_src = 0;
    this.index_dest = 0;
    this.sourceLength = compressed.length;
    this._resetReader();

    let bits = this.BIT_OFFSET4_MIN;
    while (this._readBit() === 1) {
      bits += 1;
      if (bits > this.BIT_OFFSET4_MAX) throw new Error("DAN2 decode error: invalid high-offset bit size");
    }
    this.BIT_OFFSET4 = bits;
    this._setMaxOffsetBits(bits);

    this._writeByte(this._readByte());

    while (this.index_src <= this.sourceLength) {
      if (this._readBit() === 1) {
        this._writeByte(this._readByte());
        continue;
      }

      const length = this._readEliasGamma();
      if (length === 0) break;

      const offset = this._readOffset(length);
      const from = this.index_dest - offset - 1;
      if (from < 0) throw new Error("DAN2 decode error: negative source offset");
      for (let i = 0; i < length; i += 1) this._writeByte(this.data_dest[from + i]);
    }

    const result = this.data_dest.slice(0, this.index_dest);
    this.data_src = null;
    this.data_dest = null;
    return result;
  }
}
