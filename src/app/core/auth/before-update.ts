// Run by the interceptor before a refused request (`426`) starts a forced update, so that a
// caller can drop what must not wait for it: the sign-in password (FR-008).
import { HttpContextToken } from '@angular/common/http';

export const BEFORE_UPDATE = new HttpContextToken<() => void>(() => () => undefined);
