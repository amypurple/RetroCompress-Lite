/**
 * Web Worker for RetroCompress Lite (module worker).
 *
 * Runs one codec job at a time so the page stays responsive, and so a codec
 * that hangs or runs out of memory can simply be stopped from the page.
 *
 * Request:  { id, op: 'roundTrip' | 'unpack', codecId, bytes: ArrayBuffer }
 * Response: { id, ok: true, value } or { id, ok: false, error }
 */

import { roundTrip, unpack } from './codecRunner.js?v=20261129-z80-timing';

self.onmessage = async (event) => {
    const { id, op, codecId, bytes } = event.data;
    try {
        const input = new Uint8Array(bytes);
        if (op === 'roundTrip') {
            const value = await roundTrip(codecId, input);
            const transfer = value.compressed ? [value.compressed.buffer] : [];
            self.postMessage({ id, ok: true, value }, transfer);
        } else if (op === 'unpack') {
            const value = await unpack(codecId, input);
            self.postMessage({ id, ok: true, value }, [value.data.buffer]);
        } else {
            throw new Error(`Unknown job: ${op}`);
        }
    } catch (error) {
        self.postMessage({ id, ok: false, error: error && error.message ? String(error.message) : String(error) });
    }
};

self.postMessage({ ready: true });
