// An error with an HTTP status. Thrown in services, turned into a JSON response by errorHandler.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
