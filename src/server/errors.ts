/** An error whose message is safe and helpful to show to the person using the app. */
export class UserError extends Error {
  constructor(
    message: string,
    public fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "UserError";
  }
}

export class NotFoundError extends UserError {
  constructor(what = "That record") {
    super(`${what} doesn't exist or you don't have access to it.`);
    this.name = "NotFoundError";
  }
}

export class AuthError extends UserError {
  constructor(message = "Your session has ended. Sign in again.") {
    super(message);
    this.name = "AuthError";
  }
}
