/**
 * Main Application Logic for RetroCompress Lite
 * Handles file processing, the codec jobs and the results board.
 *
 * Everything shown on the page is built with DOM nodes and textContent
 * (see el() in utils.js); nothing from a file ever goes through innerHTML.
 */

import {
    CODEC_CONFIG,
    detectCompressionFormat,
    getFileExtension,
    getEnabledCodecsInOrder,
    isCodecEnabled
} from './codecConfig.js';
import { JobCancelled, JobTimeout } from './workerPool.js';
import * as Utils from './utils.js';

const { el } = Utils;

const STATUS_HIDE_DELAY = 5000;

const STATE_LABELS = {
    queued: 'Waiting',
    running: 'Packing',
    failed: 'Failed',
    stopped: 'Stopped'
};

export class RetroCompressApp {
    /**
     * @param {import('./workerPool.js').CodecPool} pool
     * @param {Object} elements - DOM nodes the app writes to
     */
    constructor(pool, elements) {
        this.pool = pool;
        this.elements = elements;
        this.settings = CODEC_CONFIG.settings;

        this.session = 0;           // increases with every new file; stale jobs are ignored
        this.file = null;           // { name, baseName, bytes, format }
        this.source = null;         // bytes handed to the codecs (the file, or its unpacked content)
        this.unpacked = null;       // { codecId, data, time } when the file was unpacked
        this.entries = new Map();   // codecId -> result entry
        this.rows = new Map();      // codecId -> <li>
        this.openDetails = new Set();
        this.sortBy = 'size';
        this.statusTimer = null;

        elements.sortSelect.addEventListener('change', () => {
            this.sortBy = elements.sortSelect.value;
            this.renderBoard();
        });
        elements.cancelButton.addEventListener('click', () => this.cancelRun());
        elements.bestButton.addEventListener('click', () => {
            const best = this.bestEntry();
            if (best) this.downloadResult(best);
        });
        elements.statusClose.addEventListener('click', () => this.hideStatus());
    }

    /* ------------------------------------------------------------------ */
    /* Loading a file                                                     */
    /* ------------------------------------------------------------------ */

    /**
     * Handle file upload/drop
     * @param {File} file - The uploaded file
     */
    async handleFile(file) {
        if (!file) return;

        const limit = this.settings.maxFileSize;
        if (file.size === 0) {
            this.showStatus(`${file.name} is empty. Choose a file with some data in it.`, 'error');
            return;
        }
        if (file.size > limit) {
            this.showStatus(
                `${file.name} is ${Utils.formatFileSize(file.size)}. The limit is ${Utils.formatFileSize(limit)}.`,
                'error'
            );
            return;
        }

        this.reset();
        const session = this.session;

        let bytes;
        try {
            bytes = new Uint8Array(await file.arrayBuffer());
        } catch (error) {
            if (session === this.session) this.showStatus(`Could not read ${file.name}.`, 'error');
            return;
        }
        if (session !== this.session) return;

        this.file = {
            name: file.name,
            baseName: Utils.safeBaseName(file.name),
            bytes,
            format: detectCompressionFormat(file.name)
        };
        this.source = bytes;
        this.elements.fileName.textContent = file.name;
        this.renderSource();

        if (this.file.format) {
            await this.unpackFile(session);
            if (session !== this.session) return;
        }

        this.startRun();
    }

    /** Unpack a file whose extension names one of the codecs. */
    async unpackFile(session) {
        const format = this.file.format;
        const info = CODEC_CONFIG.formats[format];
        this.showStatus(`Unpacking with ${info.name}`, 'info', { persist: true });

        try {
            const job = this.pool.run('unpack', format, this.file.bytes, { timeoutMs: this.settings.decodeTimeoutMs });
            const result = await job.promise;
            if (session !== this.session) return;
            if (result.data.length === 0) throw new Error('The stream unpacks to nothing');
            this.unpacked = { codecId: format, data: result.data, time: result.time };
            this.source = result.data;
            this.showStatus(`Unpacked with ${info.name}. Packing the original data again.`, 'success');
        } catch (error) {
            if (session !== this.session) return;
            this.unpacked = { codecId: format, data: null, time: 0, error: error.message };
            this.source = this.file.bytes;
            this.showStatus(`Not a valid ${info.name} stream. Packing the file as it is.`, 'warning');
        }
        this.renderSource();
    }

    /** Forget the current file and stop its jobs. */
    reset() {
        this.session += 1;
        this.pool.cancelAll();
        this.file = null;
        this.source = null;
        this.unpacked = null;
        this.entries.clear();
        this.rows.clear();
        this.openDetails.clear();
        this.elements.board.replaceChildren();
        this.elements.sourceSection.hidden = true;
        this.elements.resultsSection.hidden = true;
        this.elements.fileName.textContent = 'No file selected';
        this.hideStatus();
    }

    /* ------------------------------------------------------------------ */
    /* Running the codecs                                                 */
    /* ------------------------------------------------------------------ */

    /** Quick codecs first, so the board fills up right away. */
    scheduleOrder(codecIds) {
        const slow = this.settings.slowCodecs;
        const quick = codecIds.filter((id) => !slow.includes(id));
        const late = slow.filter((id) => codecIds.includes(id));
        return quick.concat(late);
    }

    startRun() {
        const codecIds = getEnabledCodecsInOrder();
        if (codecIds.length === 0) {
            this.renderBoard();
            this.showStatus('No codec is switched on. Pick at least one under Codecs.', 'warning', { persist: true });
            return;
        }
        for (const codecId of this.scheduleOrder(codecIds)) this.runCodec(codecId);
        this.renderBoard();
    }

    runCodec(codecId) {
        if (!this.source || this.entries.has(codecId)) return;

        const session = this.session;
        const entry = {
            codecId,
            state: 'queued',
            jobId: 0,
            compressed: null,
            size: 0,
            savedPercent: 0,
            compressTime: 0,
            decompressTime: 0,
            error: ''
        };
        this.entries.set(codecId, entry);

        const job = this.pool.run('roundTrip', codecId, this.source, {
            timeoutMs: this.settings.codecTimeoutMs,
            onStart: () => {
                if (session !== this.session || this.entries.get(codecId) !== entry) return;
                entry.state = 'running';
                this.renderRow(entry);
            }
        });
        entry.jobId = job.id;

        job.promise.then((outcome) => {
            if (session !== this.session || this.entries.get(codecId) !== entry) return;
            entry.compressTime = outcome.compressTime;
            entry.decompressTime = outcome.decompressTime;
            entry.z80DecodeTiming = outcome.z80DecodeTiming;
            entry.error = outcome.error;
            if (outcome.compressed && outcome.valid) {
                entry.state = 'done';
                entry.compressed = outcome.compressed;
                entry.size = outcome.compressed.length;
                entry.savedPercent = (1 - entry.size / this.source.length) * 100;
            } else {
                entry.state = 'failed';
            }
            this.onEntrySettled();
        }).catch((error) => {
            if (session !== this.session || this.entries.get(codecId) !== entry) return;
            if (error instanceof JobCancelled) {
                entry.state = 'stopped';
                entry.error = 'Stopped before it finished';
            } else if (error instanceof JobTimeout) {
                entry.state = 'stopped';
                entry.error = `${error.message}; this codec needs more time than allowed for a file this size`;
            } else {
                entry.state = 'failed';
                entry.error = error.message;
            }
            this.onEntrySettled();
        });
    }

    onEntrySettled() {
        this.renderBoard();
        if (this.pendingCount() === 0) {
            const best = this.bestEntry();
            if (best) {
                const info = CODEC_CONFIG.formats[best.codecId];
                this.showStatus(`Done. Smallest: ${info.name}, ${Utils.formatByteCount(best.size)}.`, 'success');
            } else {
                this.showStatus('Done, but no codec produced a valid stream.', 'warning', { persist: true });
            }
        }
    }

    /** Stop every codec that has not finished yet. */
    cancelRun() {
        for (const entry of this.entries.values()) {
            if (entry.state === 'queued' || entry.state === 'running') this.pool.cancel(entry.jobId);
        }
    }

    /** Called when a codec is switched on or off in the picker. */
    codecToggled(codecId) {
        if (!this.source) return;
        if (isCodecEnabled(codecId)) {
            this.runCodec(codecId);
        } else {
            const entry = this.entries.get(codecId);
            if (entry) {
                this.entries.delete(codecId);
                this.openDetails.delete(codecId);
                if (entry.state === 'queued' || entry.state === 'running') this.pool.cancel(entry.jobId);
            }
        }
        this.renderBoard();
    }

    /** Called after "all" or "none" in the picker. */
    codecsChanged() {
        if (!this.source) return;
        for (const codecId of Array.from(this.entries.keys())) {
            if (!isCodecEnabled(codecId)) this.codecToggled(codecId);
        }
        for (const codecId of this.scheduleOrder(getEnabledCodecsInOrder())) this.runCodec(codecId);
        this.renderBoard();
    }

    pendingCount() {
        let count = 0;
        for (const entry of this.entries.values()) {
            if (entry.state === 'queued' || entry.state === 'running') count += 1;
        }
        return count;
    }

    bestEntry() {
        let best = null;
        for (const entry of this.entries.values()) {
            if (entry.state === 'done' && (best === null || entry.size < best.size)) best = entry;
        }
        return best;
    }

    /* ------------------------------------------------------------------ */
    /* Downloads                                                          */
    /* ------------------------------------------------------------------ */

    downloadResult(entry) {
        if (!entry.compressed) return;
        const filename = `${this.file.baseName}_${entry.codecId}${getFileExtension(entry.codecId)}`;
        Utils.downloadBlob(entry.compressed, filename);
        this.showStatus(`Downloaded ${filename}`, 'success');
    }

    downloadUnpacked() {
        if (!this.unpacked || !this.unpacked.data) return;
        const filename = `${this.file.baseName}_unpacked.bin`;
        Utils.downloadBlob(this.unpacked.data, filename);
        this.showStatus(`Downloaded ${filename}`, 'success');
    }

    /* ------------------------------------------------------------------ */
    /* Source panel                                                       */
    /* ------------------------------------------------------------------ */

    renderSource() {
        const { sourceSection, sourceFacts, sourceActions, sourceDump } = this.elements;
        const file = this.file;
        const fact = (label, value, tone) => [
            el('dt', { text: label }),
            el('dd', { text: value, class: tone ? `tone-${tone}` : null })
        ];

        const facts = [
            ...fact('File', file.name),
            ...fact('Size', Utils.formatByteCount(file.bytes.length)),
            ...fact('CRC-32', Utils.formatCrc32(Utils.calculateCrc32(file.bytes)))
        ];

        sourceActions.replaceChildren();
        if (!file.format) {
            facts.push(...fact('Kind', 'Raw data'));
        } else {
            const info = CODEC_CONFIG.formats[file.format];
            if (!this.unpacked) {
                facts.push(...fact('Kind', `${info.name} stream, unpacking`));
            } else if (this.unpacked.data) {
                const data = this.unpacked.data;
                facts.push(
                    ...fact('Kind', `${info.name} stream`, 'good'),
                    ...fact('Unpacked size', Utils.formatByteCount(data.length)),
                    ...fact('Unpacked CRC-32', Utils.formatCrc32(Utils.calculateCrc32(data))),
                    ...fact('Unpack time', Utils.formatDuration(this.unpacked.time))
                );
                sourceActions.append(el('button', {
                    type: 'button',
                    class: 'button',
                    text: 'Download unpacked data',
                    onclick: () => this.downloadUnpacked()
                }));
            } else {
                facts.push(
                    ...fact('Kind', `Named like ${info.name}, but it does not unpack`, 'bad'),
                    ...fact('Reason', this.unpacked.error || 'Unknown error')
                );
            }
        }

        sourceFacts.replaceChildren(...facts);
        sourceDump.textContent = Utils.hexDump(this.source, 128);
        sourceSection.hidden = false;
    }

    /* ------------------------------------------------------------------ */
    /* Results board                                                      */
    /* ------------------------------------------------------------------ */

    sortedEntries() {
        const stateRank = { done: 0, running: 1, queued: 2, failed: 3, stopped: 3 };
        const name = (entry) => CODEC_CONFIG.formats[entry.codecId].name;
        const entries = Array.from(this.entries.values());

        entries.sort((a, b) => {
            if (this.sortBy === 'name') return name(a).localeCompare(name(b));
            if (stateRank[a.state] !== stateRank[b.state]) return stateRank[a.state] - stateRank[b.state];
            if (a.state === 'done') {
                if (this.sortBy.startsWith('z80-')) {
                    const path = this.sortBy.slice(4);
                    const left = a.z80DecodeTiming?.[path]?.totalCycles ?? Infinity;
                    const right = b.z80DecodeTiming?.[path]?.totalCycles ?? Infinity;
                    if (left !== right) return left - right;
                }
                if (this.sortBy === 'unpack' && a.decompressTime !== b.decompressTime) {
                    return a.decompressTime - b.decompressTime;
                }
                if (a.size !== b.size) return a.size - b.size;
            }
            return name(a).localeCompare(name(b));
        });
        return entries;
    }

    renderBoard() {
        const { board, resultsSection } = this.elements;
        if (!this.source) {
            resultsSection.hidden = true;
            return;
        }
        resultsSection.hidden = false;

        const best = this.bestEntry();
        const entries = this.sortedEntries();
        const wanted = new Set(entries.map((entry) => entry.codecId));

        for (const [codecId, row] of this.rows) {
            if (!wanted.has(codecId)) {
                row.remove();
                this.rows.delete(codecId);
            }
        }

        let rank = 0;
        let previous = null;
        for (const entry of entries) {
            if (entry.state === 'done') rank += 1;
            const row = this.renderRow(entry, entry.state === 'done' ? rank : 0, entry === best);
            // Only move a row when its position changed, to keep focus and scroll steady.
            const expectedNext = previous ? previous.nextSibling : board.firstChild;
            if (row !== expectedNext) board.insertBefore(row, expectedNext);
            previous = row;
        }

        this.renderSummary(best);
    }

    renderSummary(best) {
        const { summaryText, progress, progressText, cancelButton, bestButton, emptyNote } = this.elements;
        const total = this.entries.size;
        const pending = this.pendingCount();
        const finished = total - pending;

        emptyNote.hidden = total !== 0;
        progress.max = Math.max(total, 1);
        progress.value = finished;
        progressText.textContent = pending > 0
            ? `${finished} of ${total} codecs done`
            : `${total} ${total === 1 ? 'codec' : 'codecs'} done`;
        cancelButton.hidden = pending === 0;
        bestButton.hidden = best === null;

        const original = Utils.formatByteCount(this.source.length);
        if (best) {
            const info = CODEC_CONFIG.formats[best.codecId];
            const lead = pending > 0 ? 'Smallest so far' : 'Smallest';
            summaryText.textContent = `${original} in. ${lead}: ${Utils.formatByteCount(best.size)} with ${info.name}.`;
            bestButton.textContent = `Download smallest (${getFileExtension(best.codecId)})`;
        } else {
            summaryText.textContent = `${original} in.`;
        }
    }

    /**
     * Create or refresh the row of one codec.
     * @returns {HTMLLIElement}
     */
    renderRow(entry, rank = null, isBest = false) {
        let row = this.rows.get(entry.codecId);
        if (!row) {
            row = el('li', { class: 'score' });
            this.rows.set(entry.codecId, row);
        }
        if (rank === null) {
            // State-only refresh (queued -> running): keep the rank it had.
            rank = Number(row.dataset.rank || 0);
            isBest = row.dataset.best === 'yes';
        }

        const signature = [entry.state, rank, isBest, this.openDetails.has(entry.codecId), entry.size].join('|');
        if (row.dataset.signature === signature) return row;
        row.dataset.signature = signature;
        row.dataset.state = entry.state;
        row.dataset.rank = String(rank);
        row.dataset.best = isBest ? 'yes' : 'no';

        const info = CODEC_CONFIG.formats[entry.codecId];
        const settled = entry.state !== 'queued' && entry.state !== 'running';
        const open = settled && this.openDetails.has(entry.codecId);
        const detailsId = `details-${entry.codecId}`;
        const done = entry.state === 'done';

        let figure;
        let note;
        if (done) {
            const larger = entry.savedPercent < 0;
            figure = el('p', { class: 'score-size' }, [
                el('span', { class: 'score-bytes', text: entry.size.toLocaleString('en-US') }),
                el('span', { class: 'score-unit', text: entry.size === 1 ? ' byte' : ' bytes' })
            ]);
            note = el('p', {
                class: larger ? 'score-note tone-bad' : 'score-note',
                text: larger
                    ? `${Math.abs(entry.savedPercent).toFixed(1)}% larger than the original`
                    : `${entry.savedPercent.toFixed(1)}% smaller, verified`
            });
        } else {
            figure = el('p', { class: 'score-size score-size-pending', text: STATE_LABELS[entry.state] });
            note = el('p', {
                class: entry.error ? 'score-note tone-bad' : 'score-note',
                text: entry.error || (entry.state === 'running' ? 'Working on it' : '')
            });
        }

        const meter = el('div', { class: 'score-meter', 'aria-hidden': 'true' }, [el('span')]);
        const fill = done ? Math.max(2, Math.min(100, (entry.size / this.source.length) * 100)) : 0;
        meter.firstChild.style.width = `${fill}%`;

        const actions = el('div', { class: 'score-actions' }, [
            done && el('button', {
                type: 'button',
                class: isBest ? 'button button-primary' : 'button',
                text: `Download ${getFileExtension(entry.codecId)}`,
                'aria-label': `Download the ${info.name} file`,
                onclick: () => this.downloadResult(entry)
            }),
            entry.state === 'running' && el('button', {
                type: 'button',
                class: 'button button-quiet',
                text: 'Skip',
                'aria-label': `Skip ${info.name}`,
                onclick: () => this.pool.cancel(entry.jobId)
            }),
            entry.state !== 'queued' && entry.state !== 'running' && el('button', {
                type: 'button',
                class: 'button button-quiet',
                text: open ? 'Hide details' : 'Details',
                'aria-expanded': open ? 'true' : 'false',
                'aria-controls': detailsId,
                onclick: () => {
                    if (this.openDetails.has(entry.codecId)) this.openDetails.delete(entry.codecId);
                    else this.openDetails.add(entry.codecId);
                    const refreshed = this.renderRow(entry);
                    const toggle = refreshed.querySelector('[aria-controls]');
                    if (toggle) toggle.focus();
                }
            })
        ]);

        const parts = [
            el('span', { class: 'score-rank', text: rank > 0 ? String(rank) : '-', 'aria-label': rank > 0 ? `Rank ${rank}` : 'Not ranked' }),
            el('div', { class: 'score-main' }, [
                el('h3', { class: 'score-name' }, [
                    info.name,
                    isBest && el('span', { class: 'score-badge', text: 'Smallest' })
                ]),
                meter,
                note
            ]),
            figure,
            actions
        ];
        if (open) parts.push(this.renderDetails(entry, info, detailsId));
        row.replaceChildren(...parts);
        return row;
    }

    renderDetails(entry, info, detailsId) {
        const category = CODEC_CONFIG.categories[info.category] || 'Other';
        const facts = [
            ['By', `${info.author} (${info.year})`],
            ['Family', category],
            ['About', info.description]
        ];
        if (info.notes) facts.push(['Notes', info.notes]);
        if (entry.state === 'done' || entry.compressTime > 0) {
            facts.push(['Pack time', Utils.formatDuration(entry.compressTime)]);
        }
        if (entry.state === 'done') {
            facts.push(
                ['Unpack time (JS, best run)', Utils.formatDuration(entry.decompressTime)],
                ['CRC-32 of the packed file', Utils.formatCrc32(Utils.calculateCrc32(entry.compressed))]
            );
            const labels = { direct: 'Direct to VRAM', ram: 'Decode to RAM', 'ram-upload': 'RAM + VRAM upload' };
            for (const [path, timing] of Object.entries(entry.z80DecodeTiming || {})) {
                const buffer = timing.stagingBytes ? `; ${timing.stagingBytes.toLocaleString()} B staging buffer` : '';
                facts.push([labels[path], `~${timing.totalCycles.toLocaleString()} Z80 T-states${buffer}. ${timing.target}; ${timing.evidence}.`]);
            }
        }

        const list = el('dl', { class: 'facts' });
        for (const [label, value] of facts) {
            list.append(el('dt', { text: label }), el('dd', { text: value }));
        }
        return el('div', { class: 'score-details', id: detailsId }, [
            list,
            entry.compressed && el('pre', { class: 'dump', tabindex: '0', text: Utils.hexDump(entry.compressed, 64) })
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* Status line                                                        */
    /* ------------------------------------------------------------------ */

    /**
     * Show status message
     * @param {string} message - Message to display
     * @param {string} type - Message type (success, error, warning, info)
     * @param {{persist?: boolean}} options - Errors stay until dismissed by default
     */
    showStatus(message, type, options = {}) {
        const { status, statusText } = this.elements;
        const persist = options.persist ?? (type === 'error');

        statusText.textContent = message;
        status.dataset.type = type;
        status.hidden = false;

        clearTimeout(this.statusTimer);
        this.statusTimer = persist ? null : setTimeout(() => this.hideStatus(), STATUS_HIDE_DELAY);
    }

    hideStatus() {
        clearTimeout(this.statusTimer);
        this.statusTimer = null;
        this.elements.status.hidden = true;
    }
}
