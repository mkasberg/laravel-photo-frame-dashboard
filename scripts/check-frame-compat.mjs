// Scans the built assets for JavaScript and CSS the photo frame's Chrome 106 WebView lacks. Source
// checks (tsc's ES2022 lib, stylelint) miss dependencies and what the minifier emits; this doesn't.
// Run after `npm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const assets = 'public/build/assets';

const javascript = {
    'Array.prototype.toSorted (Chrome 110)': /\.toSorted\(/,
    'Array.prototype.toReversed (Chrome 110)': /\.toReversed\(/,
    'Array.prototype.toSpliced (Chrome 110)': /\.toSpliced\(/,
    'Array.prototype.with (Chrome 110)': /\]\.with\(|\)\.with\(/,
    'Object.groupBy / Map.groupBy (Chrome 117)': /\b(?:Object|Map)\.groupBy\(/,
    'Promise.withResolvers (Chrome 119)': /Promise\.withResolvers/,
    'Array.fromAsync (Chrome 121)': /Array\.fromAsync/,
    'String.prototype.isWellFormed (Chrome 111)': /\.(?:is|to)WellFormed\(/,
    'Set methods (Chrome 122)': /\.(?:symmetricDifference|isSubsetOf|isSupersetOf|isDisjointFrom)\(/,
    'RegExp v flag (Chrome 112)': /\/[^/\n]+\/[dgimsuy]*v[dgimsuy]*[,;)\s.]/,
};

const css = {
    'oklch/oklab/lch/lab colours (Chrome 111)': /\b(?:oklch|oklab|lch|lab)\(/,
    'color-mix() (Chrome 111)': /color-mix\(/,
    ':has() (avoided: unreliable on the frame)': /:has\(/,
    'dynamic viewport units (Chrome 108)': /\d(?:dvh|svh|lvh|dvw|svw|lvw)\b/,
    // A style rule (not an at-rule) that opens another block before it closes.
    'CSS nesting (Chrome 112)': /(?:^|[};])\s*[^@{};]+\{[^{}]*\{/,
    '4/8-digit hex colours (rejected by the frame)': /#(?:[0-9a-fA-F]{4}|[0-9a-fA-F]{8})\b(?![0-9a-fA-F])/,
    '@container (Chrome 105, unused on purpose)': /@container\b/,
    '@layer (Chrome 99, unused on purpose)': /@layer\b/,
};

let files;
try {
    files = readdirSync(assets);
} catch {
    console.error(`No ${assets}: run \`npm run build\` first.`);
    process.exit(1);
}

const problems = [];
for (const file of files) {
    const checks = file.endsWith('.js') ? javascript : file.endsWith('.css') ? css : null;
    if (!checks) continue;
    const source = readFileSync(join(assets, file), 'utf8');
    for (const [feature, pattern] of Object.entries(checks)) {
        const match = pattern.exec(source);
        if (match)
            problems.push(
                `${file}: ${feature} near "${source.slice(Math.max(0, match.index - 30), match.index + 40)}"`,
            );
    }
}

if (problems.length) {
    console.error(`Found features the frame's Chrome 106 lacks:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
}
console.log(`Frame compatibility: ${files.length} assets clean for Chrome 106.`);
