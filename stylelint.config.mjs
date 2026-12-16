// Plain CSS for the photo frame's Chrome 106 WebView: flag anything it doesn't support.
export default {
    plugins: ['stylelint-no-unsupported-browser-features'],
    rules: {
        'plugin/no-unsupported-browser-features': [
            true,
            {
                browsers: ['chrome 106'],
                severity: 'error',
                // Partial support only: Chrome 106 handles the parts of these this app uses.
                ignorePartialSupport: true,
            },
        ],
        // The frame's WebView rejects 4- and 8-digit hex colours even though caniuse says Chrome 62+.
        'color-hex-alpha': 'never',
        'color-no-invalid-hex': true,
        'selector-pseudo-class-disallowed-list': ['has'],
        'unit-disallowed-list': ['dvh', 'svh', 'lvh', 'dvw', 'svw', 'lvw'],
        'function-disallowed-list': ['oklch', 'oklab', 'color-mix', 'lch', 'lab'],
        'at-rule-disallowed-list': ['container', 'layer', 'scope'],
    },
};
