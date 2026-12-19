import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { SchemaForm } from '../components/SchemaForm';
import { I18nProvider } from '../i18n/I18nContext';

describe('@breefer/web', () => {
  it('renders localized UI and switches to Arabic RTL cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ items: [], total: 0, limit: 50, offset: 0 }), {
            status: 200,
          }),
      ),
    );

    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );

    expect(screen.getByText('Breefer Beacon')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');

    const langSelect = screen.getByLabelText('Language');
    fireEvent.change(langSelect, { target: { value: 'ar' } });
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByText('بريفير بيكون')).toBeInTheDocument();

    fireEvent.change(langSelect, { target: { value: 'en' } });
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('renders SchemaForm and disables models blocked by workspace policy with inline reason', () => {
    render(
      <I18nProvider>
        <SchemaForm
          schema={[
            {
              name: 'model',
              label: 'Model',
              type: 'model',
              required: true,
              ui: { providerField: 'provider' },
            },
          ]}
          values={{ provider: 'gemini', model: 'gemini-1.0-pro' }}
          providers={[
            {
              id: 'gemini',
              name: 'Google Gemini',
              credentialType: 'gemini_api_key',
              models: [
                {
                  id: 'gemini-2.5-flash',
                  displayName: 'Gemini 2.5 Flash',
                  contextWindow: 1_000_000,
                  maxOutputTokens: 65_536,
                  policy: { allowed: true, ruleId: 'allow-1', reason: 'Approved' },
                },
                {
                  id: 'gemini-1.0-pro',
                  displayName: 'Gemini 1.0 Pro',
                  contextWindow: 32_768,
                  maxOutputTokens: 8_192,
                  policy: {
                    allowed: false,
                    ruleId: 'deny-legacy',
                    reason: 'Deprecated model disabled by default workspace policy',
                  },
                },
              ],
            },
          ]}
          onChange={() => {}}
        />
      </I18nProvider>,
    );

    const blockedOption = screen.getByRole<HTMLOptionElement>('option', {
      name: /Gemini 1\.0 Pro/i,
    });
    expect(blockedOption.disabled).toBe(true);
    expect(
      screen.getByText(/Disabled by workspace policy: Deprecated model disabled/i),
    ).toBeInTheDocument();
  });
});
