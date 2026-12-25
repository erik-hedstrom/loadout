'use strict';

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const unauthorized = () => new HttpError(401, 'unauthorized', 'Authentication required');

// Used for both "does not exist" and "not allowed", so callers cannot tell them apart.
const notFound = () => new HttpError(404, 'not_found', 'Not found');

module.exports = { HttpError, unauthorized, notFound };
