#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { handleJsonRpcMessage, type JsonRpcRequest } from './server.js';

const apiBaseUrl = process.env['BREEFER_API_URL'] ?? 'http://localhost:4000';

const rl = createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg: JsonRpcRequest;
  try {
    msg = JSON.parse(trimmed) as JsonRpcRequest;
  } catch (err) {
    process.stderr.write(
      `[breefer-mcp] Invalid JSON input: ${err instanceof Error ? err.message : 'parse error'}\n`,
    );
    return;
  }

  void handleJsonRpcMessage(msg, { apiBaseUrl })
    .then((response) => {
      if (response) {
        process.stdout.write(`${JSON.stringify(response)}\n`);
      }
    })
    .catch((err) => {
      process.stderr.write(
        `[breefer-mcp] Handler error: ${err instanceof Error ? err.message : 'unknown'}\n`,
      );
    });
});
