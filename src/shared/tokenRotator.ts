/** Multi-token rotator with 5-minute failure backoff for the GitHub API proxy. */
export class TokenRotator {
  private static readonly FAILURE_BACKOFF_MS = 300000;
  private tokens: string[] = [];
  private currentIndex = 0;
  private readonly failedTokens = new Map<string, number>();

  public setTokens(tokens: string[]): void {
    this.tokens = [...new Set(tokens.map((t) => t.trim()).filter(Boolean))];
    this.currentIndex = 0;
    this.failedTokens.clear();
  }

  public getCurrentToken(): string {
    return this.tokens[this.currentIndex] ?? "";
  }

  public getNextToken(): string {
    for (let i = 0; i < this.tokens.length; i++) {
      this.currentIndex = (this.currentIndex + 1) % this.tokens.length;
      const token = this.tokens[this.currentIndex];
      if (token !== undefined && !this.isFailed(token)) {
        return token;
      }
    }
    return "";
  }

  public markTokenFailed(token: string): void {
    if (token.length > 0) {
      this.failedTokens.set(token, Date.now());
    }
  }

  public isFailed(token: string): boolean {
    const failedAt = this.failedTokens.get(token);
    if (failedAt === undefined) {
      return false;
    }
    if (Date.now() - failedAt >= TokenRotator.FAILURE_BACKOFF_MS) {
      this.failedTokens.delete(token);
      return false;
    }
    return true;
  }

  public getTokenCount(): number {
    return this.tokens.length;
  }
}
