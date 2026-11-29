# RetroCompress Lite - Modular Architecture

A modern, extensible compression tool for classic 8-bit compression algorithms with a clean modular architecture.

Result details distinguish **browser unpack time** from estimated **Z80
cycles** for direct VRAM, RAM decode, and RAM decode plus OS7 upload. Cycle
models apply to the measured GearColeco NTSC/SGM routines with display and
NMI off and realistic VDP timing, for supported streams of 1 to 6,144
decoded bytes. Some RAM paths use benchmark adapters. These are not
hardware or ADAM guarantees. Out-of-scope streams still compress normally
but do not show a Z80 estimate.

## 🏗️ Architecture Overview

The application is now structured with a modular design for easy maintenance and extension:

```
RetroCompress Lite/
├── index.html                    # Page markup only (no inline script or style)
├── css/
│   └── style.css                 # All styles
├── js/
│   ├── main.js                   # Page start-up: codec picker, file input, drag and drop
│   ├── app.js                    # File workflow and the results board
│   ├── workerPool.js             # Pool of Web Workers: queue, cancel, timeout, page fallback
│   ├── codecWorker.js            # The worker itself (module worker)
│   ├── codecRunner.js            # Pack / unpack / verify jobs, shared by worker and fallback
│   ├── codecConfig.js            # Codec configuration and lazy loading
│   ├── utils.js                  # Utility functions
│   └── codecs/                   # Individual codec modules
│       ├── aplib.js              # aPLib compression codec
│       ├── bitbuster12.js        # BitBuster 1.2 compression codec
│       ├── dan1.js               # DAN1 compression codec
│       ├── dan2.js               # DAN2 compression codec
│       ├── dan3.js               # DAN3 compression codec
│       ├── lzf.js                # LZF compression codec
│       ├── mdkrle.js             # MdK-RLE compression codec
│       ├── nibble.js             # Nibble RLE + data-table reference codec
│       ├── pletter.js            # Pletter 0.5 codec
│       ├── zx7.js                # ZX7 optimal compression codec
│       ├── zx0.js                # ZX0 modern v2 codec
│       ├── zxOptimal.js          # Shared optimal parser for ZX0, ZX0 Classic, ZX1 and AMYZ
│       ├── zx1.js                # ZX1 optimal codec
│       ├── zx2.js                # ZX2 compact short-offset codec
│       ├── zx0classic.js         # ZX0 Classic v1 codec
│       ├── megalz.js             # MegaLZ V4/DEC40-compatible codec
│       ├── exomizer2.js          # Exomizer 2 raw P0 codec
│       ├── msc1.js               # MSC1 four-byte sequence codec
│       └── splitrle.js           # Experimental historical split-stream RLE
└── README.md                     # This file
```

## 🚀 Features

### Universal File Support
- **Raw Files**: Compress any file in all available formats
- **Compressed Files**: Auto-detect format and decompress, then recompress in other formats
- **Format Conversion**: Convert between different compression formats seamlessly

### Smart Workflow
1. **File Analysis**: Detailed information about uploaded files
2. **Auto-Detection**: Recognizes compressed files by extension
3. **Decompression**: Extracts data from compressed files
4. **Multi-Format Compression**: Tests all available codecs
5. **Results Comparison**: Sorted by compression efficiency

### Modular Codec System
- **Easy Extension**: Add new codecs by dropping files in `/js/codecs/`
- **Configuration-Driven**: All codec metadata in `codecConfig.js`
- **Runtime Loading**: Codecs loaded dynamically with error handling
- **Interface Validation**: Ensures all codecs implement required methods

## 📦 Supported Formats

| Codec | Author | Year | Description | Extensions |
|-------|--------|------|-------------|------------|
| **DAN3** | Amy Bienvenu | 2018 | Modern LZSS tuned for ColecoVision assets | `.dan3` |
| **DAN1** | Amy Bienvenu | 2016 | Lightweight DAN-series ancestor for quick passes | `.dan1` |
| **DAN2** | Daniel Bienvenu aka NewColeco | 2017 | DAN1-derived LZ77 with variable high-offset bit-width header | `.dan2` |
| **MDK-RLE** | Marcel deKogel | 1998 | ColecoVision/ADAM-ready RLE | `.mdk`, `.rle` |
| **Nibble** | Amy Bienvenu | 2010/2026 | Legacy DAN0nibble-style RLE with 16-value data-stream references | .nibble |
| **BitBuster 1.2** | Arjan “MrBaker” Bakker | 2003 | MSX-oriented LZ77 with variable token costs | `.pck` |
| **LZF (ZX Spectrum)** | Marc Lehmann, Tom Dalby | 2005‑2020 | Fast byte-aligned LZ77 with 0xFF end marker | `.lzf` |
| **Pletter 0.5** | XL2S Entertainment | 2008 | “BitBuster on steroids” for MSX | `.plet5` |
| **ZX7** | Einar Saukas | 2012 | Optimal parse LZ77 for 8-bit screens | `.zx7` |
| **ZX0 Modern** | Einar Saukas (& Urusergi) | 2021 | ZX0 v2 inverted stream | `.zx0` |
| **ZX1** | Einar Saukas | 2021 | Faster, simpler ZX0-family stream with optimal compression | `.zx1` |
| **ZX2** | Einar Saukas | 2021 | Compact ZX1-family stream using 8-bit offsets | `.zx2` |
| **MegaLZ** | fyrex/mhm stream; independent Amy Studio encoder | 2005 / 2026 | MegaLZ V4/DEC40-compatible LZ stream | `.mlz` |
| **Exomizer P0** | Magnus Lind; independent Amy Studio browser codec | 2002 / 2026 | Exomizer 2 raw P0 stream with deterministic optimal parsing | `.exo` |
| **MSC1** | Marco Spedaletti; independent RetroCompress Lite encoder | 2021 / 2026 | Fast four-byte sequence codec used by ugBASIC | `.msc1` |
| **ZX0 Classic** | Einar Saukas | 2019-2021 | Original ZX0 v1 stream, kept distinct from v2 | `.zx0c`, `.zx0v1` |
| **aPLib** | Jørgen Ibsen | 1998 | Beam-search encoder with reuse seeding & near-match bias | `.apl`, `.aplib` |
| **SplitRLE (experimental)** | Historical ColecoVision format; Amy container | 1983 / 2026 | Separate control/payload RLE streams | `.srle`, `.splitrle` |

### ZX0 stream versions

`ZX0 Modern` and `ZX0 Classic` are deliberately separate codecs. Modern uses
the ZX0 v2 inverted Elias-gamma stream used by Amy Studio. Classic emits the
older v1 stream used by some established Z80 toolchains. Their files and
decompressors are not assumed to be interchangeable.

### SplitRLE status and origin

SplitRLE was recovered from the graphics loader in *Ken Uston's
Blackjack/Poker* for ColecoVision. Clyde Hager is credited as the game's
programmer, but the descriptive name does not claim authorship of the original
codec. The browser container adds a two-byte payload offset so its separate
control and payload streams remain relocatable.

The 2026 Amy corpus audit verified 285 graphics resources by round trip.
SplitRLE beat MDK-RLE on 26 resources and tied on 4, but was 4,810 bytes larger
in aggregate and about 3.3% slower in the static timing model. It is included
here for preservation and comparison, not as a recommended default.

### Note about the Nibble codec name

`Nibble` in this project is the public RetroCompress-Lite name for Amy/NewColeco's legacy `DAN0nibble`-derived ColecoVision format. It is not intended to describe or claim compatibility with other unrelated compressors named “nibble” in other 8-bit homebrew scenes, including Amstrad CPC tooling. This implementation preserves the DAN0nibble-style command semantics and adds a relocatable 2026 stream header for browser/project-file use.

Historical source: the public AtariAge ColecoVision Programming thread “DAN0 - My proposed compression algorithm”, posted by `newcoleco` on March 19, 2010. In that thread, DAN0 was presented as an RLE-first improvement over Marcel de Kogel's Coleco library RLE: keep RLE because it is fast on ColecoVision, then improve the encoded data stream to save more ROM space. The same discussion records later cleanup of `di`/`ei` around VDP routines and compares DAN0 with early DAN1 ideas. A concrete GhostBlaster-era result reported there was 32,621 bytes with Marcel's RLE versus 29,732 bytes after DAN0, saving 2,889 bytes, about 8% of a 32KB cartridge.

## 🔧 Adding New Codecs

### Step 1: Create Codec Module

Create a new file in `/js/codecs/yourcodec.js`:

```javascript
/**
 * Your Codec Name
 * Description and attribution
 */

export class YourCodec {
    constructor() {
        // Initialize codec
    }

    /**
     * Compress data (required method)
     * @param {Uint8Array} data - Input data
     * @param {Object} options - Compression options
     * @returns {Promise<Uint8Array>} Compressed data
     */
    async compress(data, options = {}) {
        // Your compression implementation
        return new Uint8Array([/* compressed data */]);
    }

    /**
     * Decompress data (required method)
     * @param {Uint8Array} compressedData - Compressed input
     * @param {Object} options - Decompression options
     * @returns {Promise<Uint8Array>} Decompressed data
     */
    async decompress(compressedData, options = {}) {
        // Your decompression implementation
        return new Uint8Array([/* decompressed data */]);
    }

    // Optional: Add codec-specific methods
    getCompressionStats() {
        return { /* statistics */ };
    }
}
```

### Step 2: Update Configuration

Add your codec to `codecConfig.js`:

```javascript
export const CODEC_CONFIG = {
    formats: {
        // ... existing codecs ...
        yourcodec: {
            name: 'Your Codec Name',
            author: 'Your Name',
            year: '2024',
            description: 'Description of your codec',
            extensions: ['.yourext'],
            module: './js/codecs/yourcodec.js',
            className: 'YourCodec',
            enabled: true,
            category: 'custom'
        }
    }
    // ... rest of config
};
```

### Step 3: Test Your Codec

The system will automatically:
- Load your codec on startup
- Validate the interface (compress/decompress methods)
- Display status in the codec status panel
- Include it in compression comparisons

## 🛠️ Development

### Required Interface

All codecs must implement:

```javascript
class CodecInterface {
    async compress(data, options) {
        // Must return Promise<Uint8Array>
    }
    
    async decompress(compressedData, options) {
        // Must return Promise<Uint8Array>
    }
}
```

### Configuration Options

```javascript
{
    name: 'Display Name',           // Required: Shown in UI
    author: 'Author Name',          // Required: Attribution
    year: 'YYYY',                   // Required: Release year
    description: 'Description',     // Required: Tooltip text
    extensions: ['.ext1', '.ext2'], // Required: File extensions
    module: './path/to/module.js',  // Required: ES6 module path
    className: 'ClassName',         // Required: Export class name
    enabled: true,                  // Optional: Enable/disable
    category: 'category'            // Optional: Grouping
}
```

### Error Handling

The system includes comprehensive error handling:
- **Module Loading**: Failed modules are logged and skipped
- **Interface Validation**: Missing methods are detected
- **Runtime Errors**: Compression/decompression failures are caught
- **User Feedback**: Clear error messages in the UI

## 🎯 Use Cases

### Format Conversion
Drop a `.zx7` file → Get `.dan3`, `.plet5`, `.zx0` versions

### Compression Comparison
Upload any file → See which codec gives the best ratio

### Decompression Tool
Extract original data from any supported compressed file

### Development Testing
Test your codec against established formats

## 📈 Performance Considerations

- **Web Workers**: every codec job runs in a module worker (`js/codecWorker.js`), several in
  parallel, so the page never freezes. A job can be skipped, stopped, or times out
  (`settings.codecTimeoutMs`); its worker is terminated and replaced. Browsers without
  module workers run the same jobs on the page, one at a time.
- **Lazy codecs**: a codec module is loaded, and its buffers allocated, only when a job needs it.
- **Quick codecs first**: `settings.slowCodecs` are scheduled last so results appear at once.
- **Verification**: each packed stream is unpacked in the worker and compared byte for byte.

## Security Notes

- `index.html` carries a Content Security Policy: only same-origin scripts, workers and
  styles, plus Google Fonts. No inline script, no `eval`, no network access from scripts.
  VS Code Live Server injects an inline reload script that the policy blocks; reload by
  hand, or remove the `<meta http-equiv="Content-Security-Policy">` tag while developing.
- The page is built with DOM nodes and `textContent`; file names and codec error messages
  are never parsed as HTML.
- `settings.maxFileSize` is checked before a file is read. Download names are sanitised.
- Decoders reject truncated streams and oversized outputs instead of looping or filling
  memory, and they run in a worker with a time limit (`settings.decodeTimeoutMs`).

## Tests

```
node tests/test-all-codecs.mjs       # every codec, round-trips and regressions
node tests/test-added-codecs.mjs
node tests/test-exomizer2-codec.mjs
node tests/test-msc1-codec.mjs
```

## 🔍 Debugging

Enable debug mode in `codecConfig.js`:

```javascript
settings: {
    enableDebugMode: true
}
```

This provides:
- Detailed console logging
- Codec loading information
- Performance timing
- Error stack traces

## 📝 License & Attribution

This project is a modular framework designed to preserve and celebrate the history of 8-bit compression. Full credit goes to the original authors:

- **aPLib**: © 1998 Jørgen Ibsen.
- **SplitRLE**: recovered historical ColecoVision format; descriptive name and relocatable container by Amy Bienvenu.
- **BitBuster 1.2**: © 2003 Arjan “MrBaker” Bakker.
- **ZX0 / ZX7**: © 2012-2021 Einar Saukas.
- **Pletter**: © 2008 XL2S Entertainment (Sander Zuidema).
- **DAN1 / DAN3**: © 2016-2018 Amy Bienvenu (formerly Daniel Bienvenu / NewColeco).
- **Nibble**: © Amy Bienvenu / NewColeco, based on the legacy DAN0nibble decompressor idea.
- **MDK-RLE**: © 1998 Marcel de Kogel.
- **LZF**: © 2000-2010 Marc Alexander Lehmann.
- **MSC1**: © 2021-2026 Marco Spedaletti; format-compatible browser implementation added independently for RetroCompress Lite.

The modular architecture and web interface are designed for educational and preservation purposes, maintaining full attribution to the original algorithm creators.

## 🤝 Contributing

To contribute a new codec:

1. Implement the required interface
2. Add comprehensive tests
3. Update the configuration
4. Submit with proper attribution
5. Include documentation and examples

The goal is to preserve and celebrate the innovation of classic compression algorithms while making them accessible through modern web technologies.

