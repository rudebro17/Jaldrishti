// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { AssistantPage } from '../routes/AssistantPage.js';
import * as apiMod from '../lib/api.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AssistantPage (/assistant)', () => {
  it('sends quick chip message, renders reply, and expands Data used', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiMod, 'requestChat').mockResolvedValue({
      reply: 'Temp=28.4 °C, DO=6.2 mg/L. Feed-safety verdict: safe.',
      used_context: { node_id: 'sim_tank', feed_verdict: 'safe' },
      emergency: false,
    });

    render(
      <AssistantPage
        nodeId="sim_tank"
        apiBaseUrl="http://localhost:8000/api/v1"
        getIdToken={async () => 'tok-123'}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Is it safe to feed right now?' }));
    expect(await screen.findByText(/Feed-safety verdict: safe/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Data used' }));
    expect(screen.getByText(/"feed_verdict": "safe"/)).toBeInTheDocument();
  });

  it('surfaces rate limit or timeout errors cleanly', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiMod, 'requestChat').mockRejectedValue(
      new Error('Rate limit reached. Please wait a minute before sending another message.'),
    );

    render(
      <AssistantPage
        nodeId="sim_tank"
        apiBaseUrl="http://localhost:8000/api/v1"
        getIdToken={async () => 'tok-123'}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Is it safe to feed right now?' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Rate limit reached');
  });
});
