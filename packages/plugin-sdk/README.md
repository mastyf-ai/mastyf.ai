# @mastyf_ai/plugin-sdk

> **Status:** other code in this repository uses this package, but its npm release (4.1.7, July 2026) is old and isn't kept up to date.

Stable v3.0 detector plugin API for Mastyf AI.

```bash
pnpm add @mastyf_ai/plugin-sdk
```

```typescript
import { createDetectorPlugin } from '@mastyf_ai/plugin-sdk';

export default createDetectorPlugin({
  name: 'acme-pii-scanner',
  version: '1.0.0',
  onLoad() { console.error('[acme] loaded'); },
  scanArguments(text, ctx) {
    if (/SSN-\d{3}-\d{2}-\d{4}/.test(text)) {
      return [{ type: 'ssn', location: ctx.location || 'args', severity: 'HIGH', redacted: 'SSN-[REDACTED]' }];
    }
    return [];
  },
});
```

Enable at runtime:

```bash
export MASTYF_AI_PLUGINS_ENABLED=true
export MASTYF_AI_PLUGIN_PATH=/path/to/built/plugins
```

See [docs/PLUGIN_SDK.md](../../docs/PLUGIN_SDK.md) for publishing and lifecycle details.
