import { ApiError } from '../../lib/api';

export const errText = (e, dflt) => (e instanceof ApiError ? e.message : dflt);
