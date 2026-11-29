/**
 * Page start-up for RetroCompress Lite: codec picker, file input, drag and drop.
 */

import {
    CODEC_CONFIG,
    getCodecList,
    isCodecEnabled,
    getEnabledCodecCount,
    toggleCodec,
    enableAllCodecs,
    disableAllCodecs
} from './codecConfig.js';
import { CodecPool } from './workerPool.js?v=20261129-z80-timing';
import { RetroCompressApp } from './app.js?v=20261129-timing-sort';
import { el, formatFileSize } from './utils.js';

const STORAGE_KEY = 'retrocompress.disabledCodecs';
const byId = (id) => document.getElementById(id);

let app = null;

/* ---------------------------------------------------------------------- */
/* Remembering which codecs are switched off                              */
/* ---------------------------------------------------------------------- */

function restoreCodecSelection() {
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        if (!Array.isArray(stored)) return;
        const known = new Set(getCodecList());
        for (const codecId of stored) {
            if (typeof codecId === 'string' && known.has(codecId)) toggleCodec(codecId, false);
        }
    } catch (error) {
        // Storage can be unavailable or hold something unexpected; start with everything on.
    }
}

function saveCodecSelection() {
    try {
        const disabled = getCodecList().filter((codecId) => !isCodecEnabled(codecId));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(disabled));
    } catch (error) {
        // Not being able to remember the selection is not worth interrupting anyone.
    }
}

/* ---------------------------------------------------------------------- */
/* Codec picker                                                           */
/* ---------------------------------------------------------------------- */

function refreshCodecPicker() {
    for (const chip of document.querySelectorAll('.chip[data-codec]')) {
        chip.setAttribute('aria-pressed', isCodecEnabled(chip.dataset.codec) ? 'true' : 'false');
    }
    byId('codecCount').textContent = `${getEnabledCodecCount()} of ${getCodecList().length} on`;
}

function buildCodecPicker() {
    const groups = byId('codecGroups');
    const byCategory = new Map();
    for (const codecId of getCodecList()) {
        const category = CODEC_CONFIG.formats[codecId].category;
        if (!byCategory.has(category)) byCategory.set(category, []);
        byCategory.get(category).push(codecId);
    }

    groups.replaceChildren();
    for (const [category, codecIds] of byCategory) {
        const chips = codecIds.map((codecId) => {
            const info = CODEC_CONFIG.formats[codecId];
            return el('button', {
                type: 'button',
                class: 'chip',
                dataset: { codec: codecId },
                title: info.description,
                text: info.name,
                onclick: () => {
                    toggleCodec(codecId);
                    saveCodecSelection();
                    refreshCodecPicker();
                    app.codecToggled(codecId);
                }
            });
        });
        groups.append(el('div', { class: 'chip-group' }, [
            el('h3', { class: 'chip-group-title', text: CODEC_CONFIG.categories[category] || 'Other' }),
            el('div', { class: 'chips' }, chips)
        ]));
    }

    const setAll = (enable) => {
        if (enable) enableAllCodecs();
        else disableAllCodecs();
        saveCodecSelection();
        refreshCodecPicker();
        app.codecsChanged();
    };
    byId('codecsAll').addEventListener('click', () => setAll(true));
    byId('codecsNone').addEventListener('click', () => setAll(false));

    // Open on wide screens, folded away on phones where it would fill the screen.
    byId('codecPanel').open = window.matchMedia('(min-width: 800px)').matches;
    refreshCodecPicker();
}

/* ---------------------------------------------------------------------- */
/* File input and drag and drop                                           */
/* ---------------------------------------------------------------------- */

function setupFileInput() {
    const fileInput = byId('fileInput');

    fileInput.addEventListener('change', () => {
        if (fileInput.files.length > 0) app.handleFile(fileInput.files[0]);
        // Clear it so picking the same file again triggers "change" again.
        fileInput.value = '';
    });

    byId('resetButton').addEventListener('click', () => {
        app.reset();
        fileInput.focus();
    });
}

function setupDragAndDrop() {
    const overlay = byId('dropOverlay');
    let depth = 0;

    const carriesFiles = (event) => Boolean(event.dataTransfer) && Array.from(event.dataTransfer.types).includes('Files');
    const hide = () => {
        depth = 0;
        overlay.hidden = true;
    };

    document.addEventListener('dragenter', (event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        depth += 1;
        overlay.hidden = false;
    });
    document.addEventListener('dragover', (event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault(); // required for "drop" to fire
        event.dataTransfer.dropEffect = 'copy';
    });
    document.addEventListener('dragleave', (event) => {
        if (!carriesFiles(event)) return;
        depth -= 1;
        if (depth <= 0) hide();
    });
    document.addEventListener('drop', (event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault(); // otherwise the browser navigates to the file
        hide();
        if (event.dataTransfer.files.length > 0) app.handleFile(event.dataTransfer.files[0]);
    });
}

/* ---------------------------------------------------------------------- */
/* Start                                                                  */
/* ---------------------------------------------------------------------- */

function start() {
    restoreCodecSelection();

    app = new RetroCompressApp(new CodecPool(), {
        fileName: byId('fileName'),
        sourceSection: byId('sourceSection'),
        sourceFacts: byId('sourceFacts'),
        sourceActions: byId('sourceActions'),
        sourceDump: byId('sourceDump'),
        resultsSection: byId('resultsSection'),
        summaryText: byId('summaryText'),
        progress: byId('progress'),
        progressText: byId('progressText'),
        cancelButton: byId('cancelButton'),
        bestButton: byId('bestButton'),
        sortSelect: byId('sortSelect'),
        emptyNote: byId('emptyNote'),
        board: byId('board'),
        status: byId('status'),
        statusText: byId('statusText'),
        statusClose: byId('statusClose')
    });

    byId('sizeLimit').textContent = formatFileSize(CODEC_CONFIG.settings.maxFileSize);
    buildCodecPicker();
    setupFileInput();
    setupDragAndDrop();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
