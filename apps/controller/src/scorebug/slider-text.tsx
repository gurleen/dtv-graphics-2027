/** What a slider's bound values say, as its cue row shows them: the words and figures the renderer would get. */

export type Values = Readonly<Record<string, unknown>>;

const said = (value: unknown) => String(value ?? '').trim();

/** A scene's numbered rows, `column1Headline` and `column1Detail` being the first. One whose first field is blank shows nothing. */
function rowsOf<F extends string>(values: Values, group: string, fields: readonly [F, ...F[]]): readonly Readonly<Record<F, string>>[] {
  const rows: Record<F, string>[] = [];
  for (let n = 1; said(values[`${group}${n}${fields[0]}`]); n++) {
    rows.push(Object.fromEntries(fields.map((field) => [field, said(values[`${group}${n}${field}`])])) as Record<F, string>);
  }
  return rows;
}

/** Pairs the graphic sets large and small, read across: `10-0 RUN OVER 2:31`. */
const Pairs = (props: { readonly pairs: readonly (readonly [large: string, small: string])[] }) => (
  <span className="pairs">
    {props.pairs.map(([large, small], index) => (
      <span key={index} className="pair">
        {large} <span className="muted">{small}</span>
      </span>
    ))}
  </span>
);

export const infoText = (values: Values) => <Pairs pairs={rowsOf(values, 'column', ['Headline', 'Detail']).map((row) => [row.Headline, row.Detail])} />;

export const playerText = (values: Values) => (
  <Pairs
    pairs={[
      [`#${said(values.jerseyNumber)} ${said(values.firstName)} ${said(values.lastName)}`.replace('  ', ' '), said(values.detail)],
      ...rowsOf(values, 'fact', ['Value', 'Label']).map((row) => [row.Value, row.Label] as const),
    ]}
  />
);

export const teamFiveText = (values: Values) => (
  <Pairs pairs={rowsOf(values, 'player', ['Name', 'Figure']).map((row) => [row.Name, [row.Figure, said(values.figureLabel)].filter(Boolean).join(' ')])} />
);

/** Both starting fives in the order they air, each starter beside their own figure: a season average or a position. */
export const startingFiveText = (values: Values) => (
  <>
    {(['first', 'second'] as const).map((team) => (
      <span key={team} className="five">
        <Pairs pairs={rowsOf(values, `${team}Player`, ['Name', 'Figure', 'Label']).map((row) => [row.Name, [row.Figure, row.Label].filter(Boolean).join(' ')])} />
      </span>
    ))}
  </>
);

/** The ten names. Their lines are the figures in the rosters beside the row. */
export const onFloorText = (values: Values) => (
  <>
    {(['away', 'home'] as const).map((side) => (
      <span key={side} className="five">
        {rowsOf(values, `${side}Player`, ['Name']).map((row) => row.Name).join(', ')}
      </span>
    ))}
  </>
);

/** Two teams or players side by side as the slab stacks them, the leader of each stat marked. */
export function Comparison(props: { readonly values: Values; readonly away: string; readonly home: string }) {
  const stats = rowsOf(props.values, 'stat', ['Label', 'AwayValue', 'AwayDetail', 'AwayLeads', 'HomeValue', 'HomeDetail', 'HomeLeads']);
  return (
    <table className="comparison">
      <thead>
        <tr>
          <td />
          {stats.map((stat, index) => (
            <th key={index} scope="col">
              {stat.Label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {([['Away', props.away], ['Home', props.home]] as const).map(([side, name]) => (
          <tr key={side}>
            <th scope="row">{name}</th>
            {stats.map((stat, index) => (
              <td key={index} data-leads={stat[`${side}Leads`] === 'true' || undefined}>
                {stat[`${side}Value`]} <span className="detail">{stat[`${side}Detail`]}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const gameFlowText = (away: string, home: string) => (values: Values) => (
  <>
    <Comparison values={values} away={away} home={home} />
    <Pairs pairs={[[said(values.leadChanges), 'LEAD CHANGES'], [said(values.ties), 'TIES']]} />
  </>
);
