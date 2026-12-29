/**
 * Which pick on a control is its newest, for a page whose control saves each
 * pick as it is made. Two picks made one after the other are two saves out at
 * once. One Firestore client acknowledges its writes in the order sent, so
 * the older save answers first. A refused save puts its control back to
 * what the account holds (ADR 0293), which is right only for the newest pick:
 * an older one that is refused while a newer is still out would put the
 * control back under a save that may yet land, and nothing would move it
 * again when it did (ADR 0307).
 *
 * The count does not cover the other order. A newer pick refused before the
 * older one lands puts the control back to the value from before both, and
 * the older landing then moves nothing (ADR 0307, Known gaps).
 *
 * One instance serves a page; `K` names its controls.
 */
export class NewestPick<K extends string> {
  private readonly picks = new Map<K, number>();

  /**
   * Records a pick on `control` and answers a question to ask once its save
   * has answered: whether no pick was made on that control since. Picks on
   * another control change nothing.
   */
  take(control: K): () => boolean {
    const pick = (this.picks.get(control) ?? 0) + 1;
    this.picks.set(control, pick);
    return () => this.picks.get(control) === pick;
  }
}
