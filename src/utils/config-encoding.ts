import { parse, TomlError } from 'smol-toml';

/** Parses TOML. The library's own error quotes the lines around the problem, which can hold API keys. */
export function parseTomlConfig(text: string): Record<string, unknown> {
  try {
    return parse(text);
  } catch (err) {
    throw new Error(err instanceof TomlError ? `not valid TOML (line ${err.line}, column ${err.column})` : 'not valid TOML');
  }
}

/** Parses JSON. Node's error quotes part of the text, which can hold API keys. */
export function parseJsonConfig(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('not valid JSON (comments are not supported)');
  }
}

/**
 * Decode MCP config file bytes as UTF-8 (handles BOM and accidental UTF-16 LE exports).
 */
export function decodeConfigFile(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.toString('utf16le');
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return buffer.swap16().toString('utf16le');
  }
  let text = buffer.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text;
}
