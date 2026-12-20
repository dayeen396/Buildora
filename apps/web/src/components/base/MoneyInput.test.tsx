import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { MoneyInput } from './MoneyInput';

function ControlledMoneyHarness({ initial = '' }: { initial?: string }) {
  const [val, setVal] = useState(initial);
  return (
    <div>
      <MoneyInput aria-label="Amount" value={val} onChange={setVal} />
      <output data-testid="money-value">{val}</output>
    </div>
  );
}

describe('MoneyInput', () => {
  it('operates strictly on strings, strips invalid characters, and rounds half-up on blur', async () => {
    const user = userEvent.setup();
    render(<ControlledMoneyHarness />);

    const input = screen.getByLabelText('Amount');
    await user.type(input, 'abc1.005xyz');
    expect(screen.getByTestId('money-value').textContent).toBe('1.005');

    await user.tab();
    expect(screen.getByTestId('money-value').textContent).toBe('1.01');
  });

  it('preserves large NUMERIC(19,2) values without IEEE-754 precision loss', async () => {
    const user = userEvent.setup();
    render(<ControlledMoneyHarness />);

    const input = screen.getByLabelText('Amount');
    await user.type(input, '99999999999999999.99');
    await user.tab();
    expect(screen.getByTestId('money-value').textContent).toBe('99999999999999999.99');
  });
});
