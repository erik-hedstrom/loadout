import { it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import BuggyApp from './BuggyApp.jsx';

// Documents the bug. `it.fails` passes while the bug exists.
// Once the `key` is removed from the parent, this test starts failing,
// which is the signal to delete `.fails` (or the file).
it.fails('reproduces: typed name is cleared when the country changes', () => {
  render(<BuggyApp />);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
  fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'uk' } });
  expect(screen.getByLabelText('Name')).toHaveValue('Ada');
});
