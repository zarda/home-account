/**
 * Marks a caught failure as let go on purpose, with the reason in words.
 *
 * It does nothing at run time: no print, no report, no rethrow. It exists so that a `catch` which
 * drops a failure cannot be written empty. Lint refuses an empty `catch` block (`no-empty`, with
 * `allowEmptyCatch` off), and refuses a call to this function whose reason is anything but a
 * string literal of at least three words, so the line that swallows is also the line that says
 * what the loss costs and why that is acceptable (docs/code-comments.md). A reason belongs to its
 * site: say what is lost and what stands in for it, not that the failure is ignored.
 *
 * The failure is taken so the `catch` names what it caught, and so a later change that wants to
 * count or report these has one place to do it.
 */
export function swallowed(error: unknown, reason: string): void {
  void error;
  void reason;
}
