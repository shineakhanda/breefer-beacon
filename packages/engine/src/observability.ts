export interface Span {
  setAttribute(key: string, value: string | number | boolean): void;
  setError(error: Error): void;
  end(): void;
}

export interface EngineTracer {
  startSpan(name: string, attributes?: Record<string, string | number | boolean>): Span;
}

export const noopTracer: EngineTracer = {
  startSpan() {
    return {
      setAttribute() {},
      setError() {},
      end() {},
    };
  },
};

export class MetricsCollector {
  private readonly runCounts = new Map<string, number>();
  private readonly runDurationSumMs = new Map<string, number>();
  private readonly tokenCounts = new Map<string, number>();
  private readonly providerLatencySumMs = new Map<string, number>();
  private readonly providerCalls = new Map<string, number>();
  private policyDenials = 0;

  public recordRun(status: string, durationMs: number): void {
    this.runCounts.set(status, (this.runCounts.get(status) ?? 0) + 1);
    this.runDurationSumMs.set(status, (this.runDurationSumMs.get(status) ?? 0) + durationMs);
  }

  public recordTokens(provider: string, model: string, totalTokens: number): void {
    const key = `${provider}|${model}`;
    this.tokenCounts.set(key, (this.tokenCounts.get(key) ?? 0) + totalTokens);
  }

  public recordProviderLatency(provider: string, latencyMs: number): void {
    this.providerCalls.set(provider, (this.providerCalls.get(provider) ?? 0) + 1);
    this.providerLatencySumMs.set(
      provider,
      (this.providerLatencySumMs.get(provider) ?? 0) + latencyMs,
    );
  }

  public recordPolicyDenial(): void {
    this.policyDenials += 1;
  }

  public toPrometheusText(): string {
    const lines: string[] = [
      '# HELP breefer_runs_total Total workflow runs by status',
      '# TYPE breefer_runs_total counter',
    ];
    for (const [status, count] of this.runCounts.entries()) {
      lines.push(`breefer_runs_total{status="${status}"} ${count}`);
    }

    lines.push(
      '# HELP breefer_run_duration_ms_sum Total workflow run duration in ms by status',
      '# TYPE breefer_run_duration_ms_sum counter',
    );
    for (const [status, sum] of this.runDurationSumMs.entries()) {
      lines.push(`breefer_run_duration_ms_sum{status="${status}"} ${sum}`);
    }

    lines.push(
      '# HELP breefer_llm_tokens_total Total LLM tokens processed by provider and model',
      '# TYPE breefer_llm_tokens_total counter',
    );
    for (const [key, count] of this.tokenCounts.entries()) {
      const [provider, model] = key.split('|');
      lines.push(`breefer_llm_tokens_total{provider="${provider}",model="${model}"} ${count}`);
    }

    lines.push(
      '# HELP breefer_provider_calls_total Total LLM provider calls',
      '# TYPE breefer_provider_calls_total counter',
    );
    for (const [provider, count] of this.providerCalls.entries()) {
      lines.push(`breefer_provider_calls_total{provider="${provider}"} ${count}`);
    }

    lines.push(
      '# HELP breefer_provider_latency_ms_sum Total LLM provider latency in ms',
      '# TYPE breefer_provider_latency_ms_sum counter',
    );
    for (const [provider, sum] of this.providerLatencySumMs.entries()) {
      lines.push(`breefer_provider_latency_ms_sum{provider="${provider}"} ${sum}`);
    }

    lines.push(
      '# HELP breefer_policy_denials_total Total model policy denials',
      '# TYPE breefer_policy_denials_total counter',
      `breefer_policy_denials_total ${this.policyDenials}`,
    );

    return `${lines.join('\n')}\n`;
  }
}
