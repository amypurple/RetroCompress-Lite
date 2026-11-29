// Round-trip every configured codec on a small fixed corpus, plus the
// regressions fixed in the 2026-11 speed and safety pass.
// Run with: node tests/test-all-codecs.mjs
import assert from "node:assert/strict";
import { CODEC_CONFIG, getCodecInstance } from "../js/codecConfig.js";

let seed = 0x2545f491;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24;
const bytes = (length, make) => Uint8Array.from({ length }, (_, index) => make(index));

const cases = {
    "one byte": Uint8Array.of(7),
    "three bytes": Uint8Array.of(1, 2, 3),
    "zeros 4096": new Uint8Array(4096),
    "period 5": bytes(1500, (index) => index % 5),
    "tiles": bytes(2048, (index) => [0x00, 0xff, 0x18, 0x3c][(index >> 3) % 4] ^ (index % 97 === 0 ? 1 : 0)),
    "text-like": bytes(3000, (index) => 97 + ((index * index) >> 5) % 13),
    // Incompressible data longer than one DAN3 raw block (256 bytes):
    // the DAN3 encoder used to loop forever on this.
    "random 2048": bytes(2048, random)
};

for (const codecId of Object.keys(CODEC_CONFIG.formats)) {
    const codec = await getCodecInstance(codecId);
    for (const [label, input] of Object.entries(cases)) {
        const packed = await codec.compress(input, {});
        const unpacked = await codec.decompress(packed, {});
        assert.deepEqual(Uint8Array.from(unpacked), input, `${codecId}: round-trip failed for "${label}"`);
    }
    console.log(`${codecId}: ${Object.keys(cases).length} round-trips PASS`);
}

// DAN2: a forced width still round-trips, and the automatic choice is never
// larger than the classic 11-bit stream.
const dan2 = await getCodecInstance("dan2");
const farRepeats = bytes(9000, (index) => (index < 4500 ? random() : 0));
farRepeats.copyWithin(4500, 0, 4500);
const classic = await dan2.compress(farRepeats, { maxOffsetBits: 11 });
const automatic = await dan2.compress(farRepeats, {});
assert.deepEqual(await dan2.decompress(classic), farRepeats);
assert.deepEqual(await dan2.decompress(automatic), farRepeats);
assert.ok(automatic.length <= classic.length, "DAN2 automatic width must not be larger than 11 bits");
console.log(`dan2: width selection PASS (${classic.length} -> ${automatic.length} bytes)`);

// Truncated streams must fail with an Error instead of hanging.
const zx0 = await getCodecInstance("zx0");
const zx0Stream = await zx0.compress(cases["text-like"], {});
await assert.rejects(zx0.decompress(zx0Stream.subarray(0, zx0Stream.length - 3)), /Truncated|Invalid/);
const amyz = await getCodecInstance("amyz");
const amyzStream = await amyz.compress(cases["text-like"], {});
await assert.rejects(amyz.decompress(amyzStream.subarray(0, amyzStream.length - 3)), /Truncated|Invalid/);
const bitbuster = await getCodecInstance("bitbuster12");
assert.throws(() => bitbuster.decompress(Uint8Array.of(0xff, 0xff, 0xff, 0xff, 0)), /too large/);
console.log("truncated and oversized streams PASS");
