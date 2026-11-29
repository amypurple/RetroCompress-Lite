/**
 * A small pool of codec workers.
 *
 * - Jobs run in parallel, one per worker, and are queued when all are busy.
 * - A job can be cancelled or can time out; its worker is then terminated,
 *   which is the only reliable way to stop a codec that is stuck.
 * - When module workers are not available, jobs run one after another on the
 *   page (slower and not cancellable while running, but everything works).
 */

export class JobCancelled extends Error {
    constructor(message = 'Cancelled') {
        super(message);
        this.name = 'JobCancelled';
    }
}

export class JobTimeout extends Error {
    constructor(message = 'Timed out') {
        super(message);
        this.name = 'JobTimeout';
    }
}

function defaultPoolSize() {
    const cores = navigator.hardwareConcurrency || 2;
    const memory = navigator.deviceMemory || 4; // GB, not reported by every browser
    const byCores = Math.max(1, cores - 1); // leave one core to the page
    return Math.min(byCores, memory <= 2 ? 2 : 6);
}

export class CodecPool {
    constructor(size = defaultPoolSize()) {
        this.size = size;
        this.slots = [];        // { worker, job, ready }
        this.queue = [];        // jobs waiting for a worker
        this.nextJobId = 1;
        this.useWorkers = typeof Worker === 'function';
        this.localBusy = false;
    }

    /** 'workers' or 'page' */
    get mode() {
        return this.useWorkers ? 'workers' : 'page';
    }

    /**
     * Queue a job.
     * @param {'roundTrip'|'unpack'} op
     * @param {string} codecId
     * @param {Uint8Array} bytes input; it is copied, the caller keeps its array
     * @param {{timeoutMs?: number, onStart?: Function}} options
     * @returns {{id: number, promise: Promise<object>}}
     */
    run(op, codecId, bytes, options = {}) {
        const job = {
            id: this.nextJobId++,
            op,
            codecId,
            bytes,
            timeoutMs: options.timeoutMs || 0,
            onStart: options.onStart || null,
            timer: null,
            settled: false,
            resolve: null,
            reject: null
        };
        const promise = new Promise((resolve, reject) => {
            job.resolve = resolve;
            job.reject = reject;
        });
        this.queue.push(job);
        this._dispatch();
        return { id: job.id, promise };
    }

    /** Cancel one job, whether it is waiting or running. */
    cancel(jobId, error = new JobCancelled()) {
        const waiting = this.queue.findIndex((job) => job.id === jobId);
        if (waiting !== -1) {
            const [job] = this.queue.splice(waiting, 1);
            this._settle(job, error, null);
            return;
        }
        const slot = this.slots.find((candidate) => candidate.job && candidate.job.id === jobId);
        if (slot) {
            const job = slot.job;
            this._retire(slot);
            this._settle(job, error, null);
            this._dispatch();
        }
    }

    /** Cancel everything that is waiting or running. */
    cancelAll() {
        const waiting = this.queue.splice(0);
        for (const job of waiting) this._settle(job, new JobCancelled(), null);
        for (const slot of this.slots.slice()) {
            if (!slot.job) continue;
            const job = slot.job;
            this._retire(slot);
            this._settle(job, new JobCancelled(), null);
        }
    }

    _settle(job, error, value) {
        if (job.settled) return;
        job.settled = true;
        if (job.timer !== null) clearTimeout(job.timer);
        if (error) job.reject(error);
        else job.resolve(value);
    }

    _dispatch() {
        if (!this.useWorkers) {
            this._runLocally();
            return;
        }
        while (this.queue.length > 0) {
            let slot = this.slots.find((candidate) => candidate.job === null);
            if (!slot && this.slots.length < this.size) slot = this._spawn();
            if (!slot) return;
            if (!this.useWorkers) {
                this._runLocally();
                return;
            }
            this._start(slot, this.queue.shift());
        }
    }

    _spawn() {
        let worker;
        try {
            worker = new Worker(new URL('./codecWorker.js?v=20261129-z80-timing', import.meta.url), { type: 'module' });
        } catch (error) {
            this._fallBackToPage();
            return null;
        }
        const slot = { worker, job: null, ready: false };
        worker.onmessage = (event) => this._onMessage(slot, event.data);
        worker.onerror = (event) => {
            if (event && event.preventDefault) event.preventDefault();
            this._onWorkerError(slot, event && event.message ? event.message : 'Worker failed');
        };
        this.slots.push(slot);
        return slot;
    }

    _start(slot, job) {
        slot.job = job;
        if (job.timeoutMs > 0) {
            job.timer = setTimeout(() => {
                this.cancel(job.id, new JobTimeout(`Stopped after ${Math.round(job.timeoutMs / 1000)} s`));
            }, job.timeoutMs);
        }
        if (job.onStart) job.onStart();
        // Send a copy so the page keeps its own bytes; the copy is transferred, not cloned.
        const copy = job.bytes.slice();
        slot.worker.postMessage({ id: job.id, op: job.op, codecId: job.codecId, bytes: copy.buffer }, [copy.buffer]);
    }

    _onMessage(slot, message) {
        if (message && message.ready) {
            slot.ready = true;
            return;
        }
        const job = slot.job;
        if (!job || !message || message.id !== job.id) return;
        slot.job = null;
        if (message.ok) this._settle(job, null, message.value);
        else this._settle(job, new Error(message.error), null);
        this._dispatch();
    }

    _onWorkerError(slot, text) {
        const job = slot.job;
        const neverStarted = !slot.ready;
        this._retire(slot);
        if (neverStarted) {
            // The worker script could not even load: this browser cannot run
            // module workers. Put the job back and continue on the page.
            if (job && !job.settled) {
                if (job.timer !== null) clearTimeout(job.timer);
                job.timer = null;
                this.queue.unshift(job);
            }
            this._fallBackToPage();
            return;
        }
        if (job) this._settle(job, new Error(text), null);
        this._dispatch();
    }

    _retire(slot) {
        slot.worker.onmessage = null;
        slot.worker.onerror = null;
        slot.worker.terminate();
        slot.job = null;
        const index = this.slots.indexOf(slot);
        if (index !== -1) this.slots.splice(index, 1);
    }

    _fallBackToPage() {
        if (!this.useWorkers) return;
        this.useWorkers = false;
        for (const slot of this.slots.slice()) {
            const job = slot.job;
            this._retire(slot);
            if (job && !job.settled) {
                if (job.timer !== null) clearTimeout(job.timer);
                job.timer = null;
                this.queue.unshift(job);
            }
        }
        console.warn('Module workers are not available; codecs will run on the page.');
        this._runLocally();
    }

    async _runLocally() {
        if (this.localBusy) return;
        this.localBusy = true;
        try {
            const runner = await import('./codecRunner.js?v=20261129-z80-timing');
            while (this.queue.length > 0) {
                const job = this.queue.shift();
                if (job.onStart) job.onStart();
                // Let the page paint before a long synchronous job.
                await new Promise((resolve) => setTimeout(resolve, 30));
                if (job.settled) continue;
                try {
                    const value = job.op === 'unpack'
                        ? await runner.unpack(job.codecId, job.bytes)
                        : await runner.roundTrip(job.codecId, job.bytes);
                    this._settle(job, null, value);
                } catch (error) {
                    this._settle(job, error, null);
                }
            }
        } finally {
            this.localBusy = false;
        }
    }
}
