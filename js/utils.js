/**
 * Utility Functions for RetroCompress Lite
 * Common functions used throughout the application
 */

let crcTable = null;

function getCrcTable() {
    if (crcTable === null) {
        crcTable = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
            let crc = i;
            for (let j = 0; j < 8; j++) {
                crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
            }
            crcTable[i] = crc;
        }
    }
    return crcTable;
}

/**
 * Calculate CRC-32 checksum
 * @param {Uint8Array} data - Data to calculate checksum for
 * @returns {number} CRC-32 checksum
 */
export function calculateCrc32(data) {
    const table = getCrcTable();
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < data.length; i++) {
        crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 0xFF];
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

/**
 * Format a CRC-32 value as 8 hexadecimal digits
 * @param {number} crc - CRC-32 value
 * @returns {string} For example "0x1A2B3C4D"
 */
export function formatCrc32(crc) {
    return '0x' + crc.toString(16).toUpperCase().padStart(8, '0');
}

/**
 * Convert array to hexadecimal string
 * @param {Uint8Array} arr - Array to convert
 * @param {number} maxBytes - Maximum number of bytes to display
 * @returns {string} Hexadecimal representation
 */
export function arrayToHex(arr, maxBytes = 64) {
    if (!arr || arr.length === 0) return '';

    const bytes = Math.min(arr.length, maxBytes);
    const hexString = Array.from(arr.slice(0, bytes))
        .map(b => b.toString(16).padStart(2, '0'))
        .join(' ');

    return arr.length > maxBytes ? hexString + '...' : hexString;
}

/**
 * Hex dump with offsets, a fixed number of bytes per line
 * @param {Uint8Array} arr - Data to dump
 * @param {number} maxBytes - Maximum number of bytes to display
 * @param {number} perLine - Bytes per line
 * @returns {string} Multi-line dump
 */
export function hexDump(arr, maxBytes = 128, perLine = 8) {
    if (!arr || arr.length === 0) return '(empty)';

    const count = Math.min(arr.length, maxBytes);
    const lines = [];
    for (let offset = 0; offset < count; offset += perLine) {
        const row = [];
        for (let i = offset; i < Math.min(offset + perLine, count); i++) {
            row.push(arr[i].toString(16).toUpperCase().padStart(2, '0'));
        }
        lines.push(offset.toString(16).toUpperCase().padStart(4, '0') + '  ' + row.join(' '));
    }
    if (arr.length > count) lines.push(`... ${formatByteCount(arr.length - count)} more`);
    return lines.join('\n');
}

/**
 * Format file size in human-readable format
 * @param {number} bytes - Size in bytes
 * @returns {string} Formatted size string
 */
export function formatFileSize(bytes) {
    if (bytes === 0) return '0 bytes';

    const k = 1024;
    const sizes = ['bytes', 'KB', 'MB', 'GB'];
    const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Exact byte count with thousands separators
 * @param {number} bytes - Size in bytes
 * @returns {string} For example "12,844 bytes"
 */
export function formatByteCount(bytes) {
    return bytes.toLocaleString('en-US') + (bytes === 1 ? ' byte' : ' bytes');
}

/**
 * Format a duration
 * @param {number} ms - Duration in milliseconds
 * @returns {string} For example "85 \u00b5s", "3.2 ms", "310 ms" or "2.4 s"
 */
export function formatDuration(ms) {
    if (ms < 1) return Math.round(ms * 1000) + ' \u00b5s';
    if (ms < 10) return ms.toFixed(1) + ' ms';
    if (ms < 1000) return Math.round(ms) + ' ms';
    return (ms / 1000).toFixed(1) + ' s';
}

/**
 * Turn any file name into a safe base name for downloads: no path, no
 * extension, no control or reserved characters, bounded length.
 * @param {string} fileName - Name as given by the browser
 * @returns {string} Safe base name, never empty
 */
export function safeBaseName(fileName) {
    let name = String(fileName).split(/[\\/]/).pop();
    const dot = name.lastIndexOf('.');
    if (dot > 0) name = name.slice(0, dot);
    name = name.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/^\.+/, '').trim();
    return name.slice(0, 80) || 'file';
}

/**
 * Download data as a file
 * @param {Uint8Array} data - Data to download
 * @param {string} filename - Name of the file
 * @param {string} mimeType - MIME type of the file
 */
export function downloadBlob(data, filename, mimeType = 'application/octet-stream') {
    const blob = new Blob([data], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Some mobile browsers start the download a moment after the click.
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Compare two byte arrays for equality
 * @param {Uint8Array} arr1 - First array
 * @param {Uint8Array} arr2 - Second array
 * @returns {boolean} True if arrays are equal
 */
export function compareByteArrays(arr1, arr2) {
    if (arr1.length !== arr2.length) return false;

    for (let i = 0; i < arr1.length; i++) {
        if (arr1[i] !== arr2[i]) return false;
    }

    return true;
}

/**
 * Check if file size is within limits
 * @param {number} size - File size in bytes
 * @param {number} maxSize - Maximum allowed size
 * @returns {boolean} True if within limits
 */
export function isFileSizeValid(size, maxSize = 256 * 1024) {
    return size > 0 && size <= maxSize;
}

/**
 * Build a DOM element without innerHTML. Text always goes through
 * textContent, so file names and error messages can never inject markup.
 *
 * @param {string} tag - Element name
 * @param {Object} props - "class", "text", "dataset", "aria-*"/other attributes, or on* listeners
 * @param {Array<Node|string|null>} children - Child nodes or strings
 * @returns {HTMLElement} The new element
 */
export function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'dataset') Object.assign(node.dataset, value);
        else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
        else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of children) {
        if (child === null || child === undefined || child === false) continue;
        node.append(child);
    }
    return node;
}
