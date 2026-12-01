import { ApiError, apiErrorMessage, errorStatus, fieldErrors, isNetworkError, validationError } from '../client';

jest.mock('@/backend/lib/supabase', () => ({ supabase: { auth: { getSession: jest.fn() } } }));

describe('apiErrorMessage', () => {
  it('prefers the first field error, then the message, then the fallback', () => {
    expect(apiErrorMessage(validationError('amount', 'Too much.'))).toBe('Too much.');
    expect(apiErrorMessage(new ApiError('Nope.', 403))).toBe('Nope.');
    expect(apiErrorMessage({})).toBe('Something went wrong.');
  });

  it('turns raw database codes into plain sentences', () => {
    expect(apiErrorMessage({ code: '42501', message: 'new row violates row-level security policy' })).toBe('You do not have permission to do that.');
    expect(apiErrorMessage({ code: '23503', message: 'violates foreign key constraint' })).toBe('It is still in use and cannot be removed.');
  });

  it('names the network when the request never arrived', () => {
    const error = new TypeError('Network request failed');
    expect(isNetworkError(error)).toBe(true);
    expect(apiErrorMessage(error)).toBe('Cannot reach the server. Check your connection.');
  });
});

describe('errorStatus', () => {
  it('reads Supabase errors as the HTTP status screens expect', () => {
    expect(errorStatus(validationError('x', 'y'))).toBe(422);
    expect(errorStatus({ code: 'PGRST116' })).toBe(404);
    expect(errorStatus({ code: '42501' })).toBe(403);
    expect(errorStatus({ status: 401, message: 'JWT expired' })).toBe(401);
    expect(errorStatus('nope')).toBeNull();
  });
});

describe('fieldErrors', () => {
  it('keys the first message by field', () => {
    expect(fieldErrors(new ApiError('Invalid.', 422, { amount: ['Too much.', 'Other'], note: [] }))).toEqual({ amount: 'Too much.' });
    expect(fieldErrors(new Error('plain'))).toEqual({});
  });
});
