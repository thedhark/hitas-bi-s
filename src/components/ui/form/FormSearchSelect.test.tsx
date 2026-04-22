import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FormSearchSelect from './FormSearchSelect';

describe('FormSearchSelect', () => {
  it('filters options and selects a matching item', async () => {
    const user = userEvent.setup();
    const onSelectValue = vi.fn();

    render(
      <FormSearchSelect
        value=""
        placeholder="Search patient"
        options={[
          { value: 'UH-100', label: 'Ananya Test' },
          { value: 'UH-200', label: 'Rahul Test' },
        ]}
        onSelectValue={onSelectValue}
      />,
    );

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Ananya');

    expect(screen.getByRole('option', { name: /Ananya Test/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Rahul Test/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('option', { name: /Ananya Test/i }));

    expect(onSelectValue).toHaveBeenLastCalledWith('UH-100');
    expect(input).toHaveValue('Ananya Test');
  });

  it('clears the current value when the clear button is clicked', async () => {
    const user = userEvent.setup();
    const onSelectValue = vi.fn();

    render(
      <FormSearchSelect
        value="UH-100"
        placeholder="Search patient"
        options={[{ value: 'UH-100', label: 'Ananya Test' }]}
        onSelectValue={onSelectValue}
      />,
    );

    await user.click(screen.getByRole('button', { name: /clear selected value/i }));

    expect(onSelectValue).toHaveBeenCalledWith('');
    expect(screen.getByRole('combobox')).toHaveValue('');
  });
});
