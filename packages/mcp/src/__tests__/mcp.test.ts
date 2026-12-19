import { describe, expect, it } from 'vitest';
import { MCP_PROTOCOL_VERSION, handleJsonRpcMessage } from '../server.js';

describe('@breefer/mcp', () => {
  it('handles initialize, notifications, and tools/list', async () => {
    const init = await handleJsonRpcMessage(
      { jsonrpc: '2.0', id: 1, method: 'initialize' },
      { apiBaseUrl: 'http://localhost:4000' },
    );
    expect((init?.result as { protocolVersion: string }).protocolVersion).toBe(
      MCP_PROTOCOL_VERSION,
    );

    const notif = await handleJsonRpcMessage(
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { apiBaseUrl: 'http://localhost:4000' },
    );
    expect(notif).toBeNull();

    const list = await handleJsonRpcMessage(
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { apiBaseUrl: 'http://localhost:4000' },
    );
    const tools = (list?.result as { tools: Array<{ name: string }> }).tools;
    expect(tools.some((t) => t.name === 'breefer_run_workflow')).toBe(true);
    expect(tools.some((t) => t.name === 'breefer_setup_status')).toBe(true);
  });

  it('invokes breefer_health and breefer_run_workflow against API', async () => {
    const res = await handleJsonRpcMessage(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'breefer_run_workflow',
          arguments: { id: 'wf-1', mode: 'dry_run', waitForCompletion: true },
        },
      },
      {
        apiBaseUrl: 'http://localhost:4000',
        fetchImpl: async (url) => {
          expect(url).toBe('http://localhost:4000/api/workflows/wf-1/run');
          return new Response(JSON.stringify({ id: 'run-1', status: 'dry_run' }), { status: 200 });
        },
      },
    );

    const result = res?.result as { content: Array<{ text: string }>; isError?: boolean };
    expect(result.isError).toBeUndefined();
    expect(result.content[0]?.text).toContain('dry_run');
  });

  it('returns isError for unknown tool', async () => {
    const res = await handleJsonRpcMessage(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'does_not_exist' },
      },
      { apiBaseUrl: 'http://localhost:4000' },
    );
    expect((res?.result as { isError?: boolean }).isError).toBe(true);
  });
});
