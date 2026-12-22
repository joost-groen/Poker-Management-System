import { useT } from '../i18n.ts';
import { move } from '../line/travel.ts';
import { setPeriod, usePeriod } from '../period.ts';
import { Choice } from './Layout.tsx';

/** All time | This month: one choice shared by Ranking and Stats. */
export function PeriodSwitch() {
  const t = useT();
  return (
    <Choice label={t.ranking.period} value={usePeriod()} onChange={(p) => move(() => setPeriod(p))}
      options={[['all', t.ranking.allTime], ['month', t.ranking.thisMonth]]} />
  );
}
