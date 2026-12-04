/** The AllSport tab: starts and stops the feed that reads a Daktronics AllSport 5000 console into a game, and shows its log. */

import { FEED_SPORTS } from '@dtv/api';
import { useCallback, useEffect, useState } from 'react';
import { Button, Checkbox, ComboBox, Input, Label, ListBox, ListBoxItem, Popover } from 'react-aria-components';
import { useController } from '../app/context';
import { useStream } from '../app/streams';
import { FeedLog, FeedState, GameSelect, useCachedInput, useCall, useGameChoice } from './shared';

const HINT = {
  basketball:
    'While it runs, the AllSport console supplies the clock, shot clock and period, and the operator cannot edit them. With Score on, it also supplies score and possession; with it off, the operator keeps those. Timeouts and bonus come from StatCrew. Stop gives everything back, and is the way to set halftime or final.',
  wrestling:
    'While it runs, the AllSport console supplies the bout clock, period and riding time, and the operator cannot edit them. With Score on, it also supplies the bout score; with it off, the operator keeps it. The dual score comes from the bout results. Stop gives everything back.',
} as const;

export function AllsportTool() {
  const { api } = useController();
  const feed = useStream((signal) => api.tools.allsport.watch(undefined, { signal }), [api]);
  const { value: port, choose: rememberPort } = useCachedInput('dtv.tools.allsport.port', feed && { ...feed, value: feed.port });
  const [chosenScore, setChosenScore] = useState<boolean | null>(null);
  const [ports, setPorts] = useState<readonly string[]>([]);
  const { games, game, choose } = useGameChoice(feed, FEED_SPORTS.allsport);
  const { call, busy, error, setError } = useCall();

  const refresh = useCallback(() => api.tools.allsport.ports().then(setPorts, () => setPorts([])), [api]);
  useEffect(() => void refresh(), [refresh]);

  const sport = games.find((each) => each.id === game)?.sport === 'wrestling' ? 'wrestling' : 'basketball';
  const score = chosenScore ?? feed?.score ?? true;
  const running = feed?.state === 'running';
  const sameAsRunning = running && port === feed.port && game === feed.game && score === feed.score;

  if (!feed) return <p className="loading">Loading…</p>;

  const choosePort = (value: string) => {
    rememberPort(value);
    setError(null);
  };

  return (
    <section className="tool" aria-label="AllSport">
      <h2>AllSport</h2>
      <p className="hint">{HINT[sport]}</p>
      <FeedState feed={feed} />
      <div className="tool-form">
        <ComboBox
          className="field tool-file"
          items={ports.map((path) => ({ id: path }))}
          allowsCustomValue
          inputValue={port}
          onInputChange={choosePort}
          onSelectionChange={(key) => key !== null && choosePort(String(key))}
          menuTrigger="focus"
        >
          <Label>Port</Label>
          <div className="combo">
            <Input className="mono" placeholder="/dev/cu.usbserial-1410" spellCheck={false} />
            <Button className="combo-button" aria-label="Show ports">▾</Button>
          </div>
          <Popover className="popover tools-portal">
            <ListBox className="listbox">
              {(option: { id: string }) => <ListBoxItem className="option" id={option.id} textValue={option.id}>{option.id}</ListBoxItem>}
            </ListBox>
          </Popover>
        </ComboBox>
        <Button className="button" onPress={() => void refresh()}>
          Refresh
        </Button>
        <GameSelect
          games={games}
          game={game}
          onChange={(id) => {
            choose(id);
            setError(null);
          }}
        />
      </div>
      <div className="tool-form">
        <Checkbox className="tool-check" isSelected={score} onChange={setChosenScore}>
          <span className="check-box" aria-hidden="true">{score ? '✓' : ''}</span>
          {sport === 'wrestling' ? 'Score' : 'Score, possession'}
        </Checkbox>
        <Button className="button primary" isDisabled={busy || !port || !game || sameAsRunning} onPress={() => call(() => api.tools.allsport.start({ port, game: game as never, score }))}>
          {running && !sameAsRunning ? 'Restart' : 'Start'}
        </Button>
        <Button className="button" isDisabled={busy || !running} onPress={() => call(() => api.tools.allsport.stop())}>
          Stop
        </Button>
      </div>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <FeedLog feed={feed} label="AllSport log" />
    </section>
  );
}
