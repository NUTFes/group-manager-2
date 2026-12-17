import { vi } from 'vitest';

vi.mock('next-auth/react', () => ({
  useSession: vi.fn(),
  getSession: vi.fn(),
}));
