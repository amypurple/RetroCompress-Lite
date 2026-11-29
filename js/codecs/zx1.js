/*
 * ZX1 codec derived from the reference implementation by Einar Saukas.
 * Reference license: 3-clause BSD, Copyright (c) 2021 Einar Saukas.
 */

import { optimizeZX } from "./zxOptimal.js";

const INITIAL_OFFSET = 1;
const MAX_OFFSET_ZX1 = 32512;

const eliasBits = (value) => {
    let bits = 1;
    while ((value >>= 1) !== 0) bits += 2;
    return bits;
};

function optimize(input, offsetLimit) {
    // New-offset token: flag bit plus a one- or two-byte offset.
    const limit = Math.min(Math.max(input.length - 1, INITIAL_OFFSET), offsetLimit);
    const newOffsetBits = new Int32Array(limit + 1);
    for (let offset = 1; offset <= limit; offset += 1) newOffsetBits[offset] = 1 + (offset > 128 ? 16 : 8);
    return optimizeZX(input, 0, offsetLimit, newOffsetBits);
}

function encode(optimal, input) {
    const chain = [];
    for (let block = optimal; block; block = block.chain) chain.push(block);
    chain.reverse();

    const output = [];
    let bitMask = 0;
    let bitIndex = 0;
    let inputIndex = 0;
    let lastOffset = INITIAL_OFFSET;
    let first = true;

    const writeByte = (value) => output.push(value & 0xff);
    const writeBit = (value) => {
        if (!bitMask) {
            bitMask = 0x80;
            bitIndex = output.length;
            writeByte(0);
        }
        if (value) output[bitIndex] |= bitMask;
        bitMask >>= 1;
    };
    const writeElias = (value) => {
        let limit = 2;
        while (limit <= value) limit <<= 1;
        let mask = limit >> 1;
        while ((mask >>= 1) !== 0) {
            writeBit(1);
            writeBit(value & mask);
        }
        writeBit(0);
    };

    for (let blockIndex = 1; blockIndex < chain.length; blockIndex += 1) {
        const previous = chain[blockIndex - 1];
        const block = chain[blockIndex];
        const length = block.index - previous.index;
        if (!block.offset) {
            if (first) first = false;
            else writeBit(0);
            writeElias(length);
            for (let index = 0; index < length; index += 1) writeByte(input[inputIndex++]);
        } else if (block.offset === lastOffset) {
            writeBit(0);
            writeElias(length);
            inputIndex += length;
        } else {
            writeBit(1);
            if (block.offset > 128) {
                writeByte(255 - ((block.offset - 1) & 254));
                writeByte(252 - Math.floor((block.offset - 1) / 256) * 2 + (block.offset & 1));
            } else {
                writeByte(256 - block.offset * 2);
            }
            writeElias(length - 1);
            inputIndex += length;
            lastOffset = block.offset;
        }
    }
    writeBit(1);
    writeByte(255);
    writeByte(255);
    return Uint8Array.from(output);
}

export class ZX1Codec {
    async compress(data, options = {}) {
        const input = data instanceof Uint8Array ? data : new Uint8Array(data);
        if (!input.length) return new Uint8Array();
        const quick = Boolean(options.quick);
        return encode(optimize(input, quick ? 2176 : MAX_OFFSET_ZX1), input);
    }

    async decompress(data) {
        const input = data instanceof Uint8Array ? data : new Uint8Array(data);
        if (!input.length) return new Uint8Array();
        const output = [];
        let inputIndex = 0;
        let bitMask = 0;
        let bitValue = 0;
        let lastOffset = INITIAL_OFFSET;

        const readByte = () => {
            if (inputIndex >= input.length) throw new Error("Truncated ZX1 stream");
            return input[inputIndex++];
        };
        const readBit = () => {
            bitMask >>= 1;
            if (!bitMask) {
                bitMask = 0x80;
                bitValue = readByte();
            }
            return (bitValue & bitMask) !== 0 ? 1 : 0;
        };
        const readElias = () => {
            let value = 1;
            while (readBit()) value = (value << 1) | readBit();
            return value;
        };
        const copy = (offset, length) => {
            if (offset < 1 || offset > output.length) throw new Error("Invalid ZX1 offset");
            while (length-- > 0) output.push(output[output.length - offset]);
        };

        for (;;) {
            let length = readElias();
            while (length-- > 0) output.push(readByte());
            if (!readBit()) {
                copy(lastOffset, readElias());
                if (!readBit()) continue;
            }
            for (;;) {
                const low = readByte();
                if (low & 1) {
                    const high = readByte();
                    lastOffset = 32512 - (high & 254) * 128 - (low & 254) - (high & 1);
                } else {
                    lastOffset = 128 - low / 2;
                }
                if (lastOffset <= 0) {
                    if (inputIndex !== input.length) throw new Error("Data follows ZX1 end marker");
                    return Uint8Array.from(output);
                }
                copy(lastOffset, readElias() + 1);
                if (!readBit()) break;
            }
        }
    }
}
