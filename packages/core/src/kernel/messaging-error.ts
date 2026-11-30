export class MessagingError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'MessagingError';
  }
}
