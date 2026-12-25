import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from './App.jsx';
import OrderForm from './OrderForm.jsx';

function fillContact() {
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
  fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Rush' } });
}

describe('country dropdown', () => {
  it('keeps unrelated values when the country changes', () => {
    render(<App />);
    fillContact();
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'uk' } });

    expect(screen.getByLabelText('Name')).toHaveValue('Ada');
    expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com');
    expect(screen.getByLabelText('Notes')).toHaveValue('Rush');
    expect(screen.getByLabelText('Country')).toHaveValue('uk');
    expect(screen.getByText('Selected country: uk')).toBeInTheDocument();
  });

  it('clears only the dependent region when the country changes', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'NY' } });
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'uk' } });

    expect(screen.getByLabelText('Region')).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Scotland' })).toBeInTheDocument();
  });
});

describe('validation and submission', () => {
  it('shows errors and does not submit when required fields are missing', () => {
    const onSubmit = vi.fn();
    render(<OrderForm onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('Valid email is required')).toBeInTheDocument();
    expect(screen.getByText('Region is required')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits all values after a country change when valid', () => {
    const onSubmit = vi.fn();
    render(<App />);
    fillContact();
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'uk' } });
    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'Wales' } });
    fireEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(screen.getByText(/"name": "Ada"/)).toBeInTheDocument();
    expect(screen.getByText(/"region": "Wales"/)).toBeInTheDocument();
    expect(screen.getByText(/"notes": "Rush"/)).toBeInTheDocument();
  });

  it('calls onSubmit with the full values object', () => {
    const onSubmit = vi.fn();
    render(<OrderForm onSubmit={onSubmit} />);
    fillContact();
    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'CA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Ada',
      email: 'ada@example.com',
      country: 'us',
      region: 'CA',
      notes: 'Rush',
    });
  });
});

describe('explicit reset', () => {
  it('clears every field and resets the parent country', () => {
    render(<App />);
    fillContact();
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'uk' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));

    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(screen.getByLabelText('Email')).toHaveValue('');
    expect(screen.getByLabelText('Notes')).toHaveValue('');
    expect(screen.getByLabelText('Country')).toHaveValue('us');
    expect(screen.getByLabelText('Region')).toHaveValue('');
    expect(screen.getByText('Selected country: us')).toBeInTheDocument();
  });
});
