/**
 * Codec Configuration System for RetroCompress Lite
 * This file defines all available codecs and their metadata
 */

export const CODEC_CONFIG = {
    formats: {
        nibble: {
            name: 'Nibble',
            author: 'Amy Bienvenu (NewColeco)',
            year: 'DAN0nibble legacy / 2026 Studio codec',
            description: 'Fast ColecoVision VRAM codec derived from Amy/Daniel Bienvenu legacy DAN0nibble: RLE control stream plus 16-value data-stream references.',
            extensions: ['.nibble'],
            module: './codecs/nibble.js',
            className: 'NibbleCodec',
            enabled: true,
            category: 'rle'
        },
        mdkrle: {
            name: 'MDK-RLE',
            author: 'Marcel de Kogel',
            year: '1998',
            description: 'Classic RLE format with optimized raw/run packet encoding for Z80.',
            extensions: ['.mdk', '.rle'],
            module: './codecs/mdkrle.js',
            className: 'MdkRLECodec',
            enabled: true,
            category: 'rle'
        },
        lzf: {
            name: "LZF-ZX-Spectrum",
            author: "Marc Lehmann, Tom Dalby",
            year: "2005‑2020",
            description: "Modified LZF algorithm optimized for ZX Spectrum screen compression with END marker (0xFF) support.",
            extensions: [".lzf"],
            module: "./codecs/lzf.js",
            className: "LZFCodec",
            enabled: true,
            category: "lz77",
            notes: "Features END marker (0xFF) for stream termination instead of requiring uncompressed size."
        },
        dan3: {
            name: 'DAN3',
            author: 'Amy Bienvenu (NewColeco)',
            year: '2018',
            description: 'LZ77 variant like DAN1, using a different encoding scheme.',
            extensions: ['.dan3'],
            module: './codecs/dan3.js',
            className: 'DAN3Codec',
            enabled: true,
            category: 'lz77'
        },
        dan1: {
            name: 'DAN1',
            author: 'Amy Bienvenu (NewColeco)',
            year: '2016',
            description: 'LZ77 variant made for ColecoVision and other 8-bit systems.',
            extensions: ['.dan1'],
            module: './codecs/dan1.js',
            className: 'DAN1Codec',
            enabled: true,
            category: 'lz77'
        },
        dan2: {
            name: 'DAN2',
            author: 'Daniel Bienvenu aka NewColeco',
            year: '2017',
            description: 'DAN1-derived LZ77 stream with a variable high-offset bit width header.',
            extensions: ['.dan2'],
            module: './codecs/dan2.js',
            className: 'DAN2Codec',
            enabled: true,
            category: 'lz77'
        },
        pletter: {
            name: 'Pletter v0.5',
            author: 'Sander Zuidema, XL2S Entertainment',
            year: '2008',
            description: 'LZ77-style compressor, somewhat an improved Bitbuster, use on MSX.',
            extensions: ['.plet5'],
            module: './codecs/pletter.js',
            className: 'PletterCodec',
            enabled: true,
            category: 'lz77'
        },
        bitbuster12: {
            name: 'BitBuster 1.2',
            author: 'Arjan Bakker (MrBaker), Team Bomba',
            year: '2003',
            description: 'Started in 2002, v1.2 in Nov 2003, in response to frustration with POPCOM (MSX).',
            extensions: ['.pck'],
            module: './codecs/bitbuster12.js',
            className: 'BitBusterV12Codec',
            enabled: true,
            category: 'lz77'
        },
        zx7: {
            name: 'ZX7',
            author: 'Einar Saukas',
            year: '2012',
            description: 'Optimal LZ77 achieving best-in-class compression for ZX Spectrum',
            extensions: ['.zx7'],
            module: './codecs/zx7.js',
            className: 'ZX7Codec',
            enabled: true,
            category: 'lz77'
        },
        zx0: {
            name: 'ZX0 Modern',
            author: 'Einar Saukas (& Urusergi)',
            year: '2021',
            description: 'Modern ZX0 v2 stream with inverted Elias-gamma bits.',
            extensions: ['.zx0'],
            module: './codecs/zx0.js',
            className: 'ZX0Codec',
            enabled: true,
            category: 'lz77'
        },
        amyz: {
            name: 'AMYZ',
            author: 'Amy (AmyPurple), with Claude',
            year: '2026',
            description: 'Table-fitted LZ77 codec descended from Amy DAN codecs, with ZX0-style grammar and Exomizer-inspired offset buckets.',
            extensions: ['.amyz'],
            module: './codecs/amyz.js',
            className: 'AMYZCodec',
            enabled: true,
            category: 'lz77',
            notes: 'Standalone streams carry their 15-byte table. Amy project builds may instead share one fitted table across assets.'
        },
        upkr: {
            name: 'UPKR',
            author: 'Dennis Ranke; Z80 stream by Peter Helcmanovsky; Amy Studio JavaScript port',
            year: '2021-2026',
            description: 'Very high-ratio rANS/LZ codec for one-off loads where decompression time and work RAM are available.',
            extensions: ['.upkr'],
            module: './codecs/upkr.js',
            className: 'UpkrCodec',
            enabled: true,
            category: 'arithmetic',
            notes: 'Unlicense. ColecoVision decoding needs a 322-byte probability/work area and should not run in a frame loop.'
        },
        msc1: {
            name: 'MSC1',
            author: 'Marco Spedaletti; independent RetroCompress Lite browser encoder',
            year: '2021 / 2026',
            description: 'Fast four-byte sequence codec used by ugBASIC, suitable for compact direct-to-VRAM decoders.',
            extensions: ['.msc1'],
            module: './codecs/msc1.js',
            className: 'MSC1Codec',
            enabled: true,
            category: 'lz77'
        },
        zx1: {
            name: 'ZX1',
            author: 'Einar Saukas',
            year: '2021',
            description: 'Simpler ZX0-family stream with faster Z80 decompression and near-ZX0 compression.',
            extensions: ['.zx1'],
            module: './codecs/zx1.js',
            className: 'ZX1Codec',
            enabled: true,
            category: 'lz77'
        },
        zx2: {
            name: 'ZX2',
            author: 'Einar Saukas',
            year: '2021',
            description: 'Minimal ZX1-family stream with 8-bit offsets and a very small Z80 decoder.',
            extensions: ['.zx2'],
            module: './codecs/zx2.js',
            className: 'ZX2Codec',
            enabled: true,
            category: 'lz77'
        },
        zx0classic: {
            name: 'ZX0 Classic',
            author: 'Einar Saukas',
            year: '2019-2021',
            description: 'Classic ZX0 v1 stream, exposed separately to prevent v1/v2 format confusion.',
            extensions: ['.zx0c', '.zx0v1'],
            module: './codecs/zx0classic.js',
            className: 'ZX0ClassicCodec',
            enabled: true,
            category: 'lz77'
        },
        aplib: {
            name: 'aPLib',
            author: 'Jorgen Ibsen',
            year: '1998',
            description: 'aPLib-compatible LZ codec with a validated browser encoder and decoder.',
            extensions: ['.apl', '.aplib'],
            module: './codecs/aplib.js',
            className: 'APLibCodec',
            enabled: true,
            category: 'lz77'
        },
        megalz: {
            name: 'MegaLZ',
            author: 'fyrex/mhm stream; independent Amy Studio encoder',
            year: '2005 / 2026',
            description: 'DEC40-compatible LZ stream with a compact direct-to-VRAM Z80 decoder.',
            extensions: ['.mlz'],
            module: './codecs/megalz.js',
            className: 'MegaLZCodec',
            enabled: true,
            category: 'lz77'
        },
        exomizer: {
            name: 'Exomizer P0',
            author: 'Magnus Lind; independent Amy Studio browser codec',
            year: '2002 / 2026',
            description: 'Exomizer 2 raw P0 stream with direct ColecoVision VRAM decompression.',
            extensions: ['.exo'],
            module: './codecs/exomizer2.js',
            className: 'Exomizer2Codec',
            enabled: true,
            category: 'lz77'
        },
        splitrle: {
            name: 'SplitRLE (Experimental)',
            author: 'Historical ColecoVision format; Amy container',
            year: '1983 / 2026 container',
            description: 'Two-stream RLE recovered from Ken Uston Blackjack/Poker. Valid but usually less effective than MDK-RLE.',
            extensions: ['.srle', '.splitrle'],
            module: './codecs/splitrle.js',
            className: 'SplitRLECodec',
            enabled: true,
            category: 'experimental'
        },
    },
    
    // Add new codec categories here for easy organization
    categories: {
        rle: 'RLE Family',
        lz77: 'LZ77 Family',
        experimental: 'Experimental / Historical',
        arithmetic: 'Arithmetic Coding',
        dictionary: 'Dictionary Based'
    },
    
    // Global settings
    settings: {
        maxFileSize: 256 * 1024, // 256KB, enforced before a file is read
        codecTimeoutMs: 5 * 60 * 1000, // a codec still packing after this is stopped
        decodeTimeoutMs: 30 * 1000, // unpacking the loaded file
        // Codecs that take the longest; they are scheduled after the quick ones
        // so the first results show up right away.
        slowCodecs: ['zx0', 'zx0classic', 'zx1', 'exomizer', 'aplib', 'amyz', 'upkr'],
        enableDebugMode: false,
        defaultCompressionOrder: ['amyz', 'zx0', 'zx1', 'zx2', 'zx0classic', 'aplib', 'megalz', 'exomizer', 'upkr', 'msc1', 'dan3', 'dan2', 'dan1', 'zx7', 'pletter', 'bitbuster12', 'nibble', 'lzf', 'mdkrle', 'splitrle']
    }
};

const codecInstances = new Map();

/**
 * Get the (cached) instance of one codec, loading its module on first use.
 * Works the same in the page and inside a Web Worker.
 * @param {string} codecId - The codec identifier
 * @returns {Promise<Object>} The codec instance
 */
export function getCodecInstance(codecId) {
    if (!codecInstances.has(codecId)) {
        const config = Object.hasOwn(CODEC_CONFIG.formats, codecId) ? CODEC_CONFIG.formats[codecId] : null;
        if (!config) {
            return Promise.reject(new Error(`Unknown codec: ${codecId}`));
        }
        const loading = import(config.module).then((module) => {
            const CodecClass = module[config.className];
            if (!CodecClass) {
                throw new Error(`Class ${config.className} not found in ${config.module}`);
            }
            const instance = new CodecClass();
            if (!validateCodecInterface(instance)) {
                throw new Error(`Codec ${codecId} does not implement required interface`);
            }
            return instance;
        });
        // A failed load is not cached, so a later call can try again.
        loading.catch(() => codecInstances.delete(codecId));
        codecInstances.set(codecId, loading);
    }
    return codecInstances.get(codecId);
}

/**
 * Load every enabled codec at once (used by tests and tools; the app itself
 * loads codecs one by one inside its workers).
 * @returns {Promise<Object>} Object containing loaded codec instances
 */
export async function loadCodecs() {
    const codecs = {};
    const enabledIds = Object.keys(CODEC_CONFIG.formats).filter((id) => CODEC_CONFIG.formats[id].enabled);

    await Promise.all(enabledIds.map(async (codecId) => {
        try {
            codecs[codecId] = await getCodecInstance(codecId);
        } catch (error) {
            console.error(`Failed to load codec ${codecId}:`, error);
        }
    }));

    return codecs;
}

/**
 * Validate that a codec implements the required interface
 * @param {Object} codec - The codec instance to validate
 * @returns {boolean} True if valid, false otherwise
 */
function validateCodecInterface(codec) {
    const requiredMethods = ['compress', 'decompress'];
    
    for (const method of requiredMethods) {
        if (typeof codec[method] !== 'function') {
            console.error(`Codec missing required method: ${method}`);
            return false;
        }
    }
    
    return true;
}

/**
 * Get file extension for a codec
 * @param {string} codecId - The codec identifier
 * @returns {string} The primary file extension
 */
export function getFileExtension(codecId) {
    const config = CODEC_CONFIG.formats[codecId];
    return config?.extensions[0] || '.compressed';
}

/**
 * Detect compression format from filename
 * @param {string} fileName - The filename to analyze
 * @returns {string|null} The detected codec ID or null
 */
export function detectCompressionFormat(fileName) {
    const name = String(fileName).toLowerCase();
    const dot = name.lastIndexOf('.');
    if (dot <= 0) return null; // no extension
    const ext = name.slice(dot);
    
    for (const [codecId, config] of Object.entries(CODEC_CONFIG.formats)) {
        if (config.extensions.includes(ext)) {
            return codecId;
        }
    }
    
    return null;
}

/**
 * Get list of all codec IDs
 * @returns {string[]} Array of codec identifiers
 */
export function getCodecList() {
    return Object.keys(CODEC_CONFIG.formats);
}

/**
 * Get enabled codecs in preferred order
 * @returns {string[]} Array of enabled codec IDs in processing order
 */
export function getEnabledCodecsInOrder() {
    const enabledCodecs = Object.keys(CODEC_CONFIG.formats).filter(
        id => CODEC_CONFIG.formats[id].enabled
    );
    return sortCodecIds(enabledCodecs);
}

/**
 * Sort codec IDs in the preferred processing order
 * @param {string[]} codecIds - Codec identifiers to sort
 * @returns {string[]} The same array, sorted
 */
export function sortCodecIds(codecIds) {
    const enabledCodecs = codecIds;
    
    // Sort by default order, then alphabetically for any not in default order
    const defaultOrder = CODEC_CONFIG.settings.defaultCompressionOrder;
    
    return enabledCodecs.sort((a, b) => {
        const indexA = defaultOrder.indexOf(a);
        const indexB = defaultOrder.indexOf(b);
        
        if (indexA !== -1 && indexB !== -1) {
            return indexA - indexB;
        } else if (indexA !== -1) {
            return -1;
        } else if (indexB !== -1) {
            return 1;
        } else {
            return a.localeCompare(b);
        }
    });
}

/**
 * Add a new codec configuration (for runtime codec loading)
 * @param {string} codecId - Unique identifier for the codec
 * @param {Object} config - Codec configuration object
 */
export function addCodecConfig(codecId, config) {
    if (CODEC_CONFIG.formats[codecId]) {
        console.warn(`Codec ${codecId} already exists, overwriting...`);
    }
    
    // Validate required config fields
    const required = ['name', 'author', 'year', 'description', 'extensions', 'module', 'className'];
    for (const field of required) {
        if (!config[field]) {
            throw new Error(`Missing required config field: ${field}`);
        }
    }
    
    CODEC_CONFIG.formats[codecId] = {
        enabled: true,
        category: 'custom',
        ...config
    };
}

/**
 * Enable or disable a codec
 * @param {string} codecId - The codec identifier
 * @param {boolean} enabled - Whether to enable the codec
 */
export function setCodecEnabled(codecId, enabled) {
    if (CODEC_CONFIG.formats[codecId]) {
        CODEC_CONFIG.formats[codecId].enabled = enabled;
    } else {
        console.warn(`Codec ${codecId} not found`);
    }
}

/**
 * Get codec information
 * @param {string} codecId - The codec identifier
 * @returns {Object|null} Codec configuration or null if not found
 */
export function getCodecInfo(codecId) {
    return CODEC_CONFIG.formats[codecId] || null;
}

/**
 * Enable or disable a codec for compression testing
 * @param {string} codecId - The codec identifier
 * @param {boolean} enabled - Whether to enable the codec
 * @returns {boolean} Success status
 */
export function toggleCodec(codecId, enabled = null) {
    if (CODEC_CONFIG.formats[codecId]) {
        // If enabled is null, toggle current state
        if (enabled === null) {
            CODEC_CONFIG.formats[codecId].enabled = !CODEC_CONFIG.formats[codecId].enabled;
        } else {
            CODEC_CONFIG.formats[codecId].enabled = enabled;
        }
        
        const newState = CODEC_CONFIG.formats[codecId].enabled;
        return true;
    } else {
        console.warn(`Codec ${codecId} not found`);
        return false;
    }
}

/**
 * Get the enabled state of a codec
 * @param {string} codecId - The codec identifier
 * @returns {boolean} Whether the codec is enabled
 */
export function isCodecEnabled(codecId) {
    return CODEC_CONFIG.formats[codecId]?.enabled || false;
}

/**
 * Get count of enabled codecs
 * @returns {number} Number of enabled codecs
 */
export function getEnabledCodecCount() {
    return Object.values(CODEC_CONFIG.formats).filter(config => config.enabled).length;
}

/**
 * Enable all codecs
 */
export function enableAllCodecs() {
    for (const codecId in CODEC_CONFIG.formats) {
        CODEC_CONFIG.formats[codecId].enabled = true;
    }
}

/**
 * Disable all codecs
 */
export function disableAllCodecs() {
    for (const codecId in CODEC_CONFIG.formats) {
        CODEC_CONFIG.formats[codecId].enabled = false;
    }
}
