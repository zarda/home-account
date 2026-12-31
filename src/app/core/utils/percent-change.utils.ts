/**
 * Whether a change in percent is none, to the tenth of a percent a change is
 * printed at. Such a change is said in words, `common.noChange`, in place of
 * a figure of nothing, with no arrow and in neither the good colour nor the
 * bad. A stat card's chip and Reports' Monthly Details both ask here.
 */
export function roundsToNoChange(percent: number): boolean {
  return Math.round(Math.abs(percent) * 10) === 0;
}
