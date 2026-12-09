import { render, screen } from '@testing-library/react';
import App from './App';

describe('GivenchiCodes public page', () => {
  it('renders the brand, service offer, and consultation entry point', () => {
    render(<App />);

    expect(screen.getByRole('link', { name: /givenchicodes home/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /hardest problem/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /practical expertise/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /consultation/i }).length).toBeGreaterThan(0);
  });
});
