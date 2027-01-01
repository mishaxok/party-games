import { describe, expect, it } from 'vitest';
import { WHO_THEMES, type WhoVoteCard } from '@party/shared';
import { content, Table, who } from './table.fixture.js';

/** A trip that has begun, on the first card of the type. */
function onCard(type: 'vote' | 'hero' = 'vote', players = 4, settings = {}): Table {
  const table = new Table(players, settings);
  expect(table.start()).toBe('ok');
  table.toCard(type);
  return table;
}
const kind = (table: Table) => table.view().game.trip?.step.kind ?? table.view().phase;

describe('the settings', () => {
  it('are the host’s, and only what there is to choose', () => {
    const table = new Table();
    expect(table.view().game.settings).toEqual({ program: 'trip', jokes: true, whose: true, facts: true, heroTruth: true, remix: true, context: true, camera: true, packIds: [], final: true, finalCard: 'twoTruths', length: 'normal', level: 1, themes: [...WHO_THEMES], pace: 'normal', lang: 'ru', anonymous: false });
    expect(table.change({ length: 'short' }, 'p2')).toBe('NOT_HOST');
    expect(table.change({ length: 'long', level: 0, pace: 'calm', themes: ['money', 'travel', 'money'] })).toBe('ok');
    expect(table.view().game.settings).toEqual({ program: 'trip', jokes: true, whose: true, facts: true, heroTruth: true, remix: true, context: true, camera: true, packIds: [], final: true, finalCard: 'twoTruths', length: 'long', level: 0, pace: 'calm', lang: 'ru', themes: ['travel', 'money'], anonymous: false });
    for (const bad of [null, [], 'x', { length: 'huge' }, { level: 3 }, { level: '1' }, { pace: 1 }, { themes: 'love' }, { themes: ['space'] }, { length: null }, { pace: 'toString' }, { anonymous: 1 }]) {
      expect(table.change(bad), JSON.stringify(bad)).toBe('INVALID_SETTINGS');
    }
    table.change({ themes: [...WHO_THEMES] });
    table.start();
    expect(table.change({ length: 'short' })).toBe('GAME_IN_PROGRESS');
  });

  it('too few themes for the length: no start, and everybody sees how many stops there are', () => {
    const table = new Table(4, { themes: ['money', 'work', 'home'] });
    expect(table.view().game.stopsAvailable).toBe(3);
    expect(table.start()).toBe('NOT_ENOUGH_STOPS');
    table.change({ length: 'short' });
    expect(table.start()).toBe('ok');
  });

  it('needs three players', () => {
    expect(new Table(2).start()).toBe('NOT_ENOUGH_PLAYERS');
    expect(new Table(3).start()).toBe('ok');
  });

  it('the list of themes says how many stops each has on each level', () => {
    const { themes } = who.catalog('ru');
    expect(themes.map((theme) => theme.id)).toEqual([...WHO_THEMES]);
    expect(themes.find((theme) => theme.id === 'love')!.stops).toEqual({ 0: 1, 1: 2, 2: 3 });
    expect(themes.find((theme) => theme.id === 'party')!.stops).toEqual({ 0: 0, 1: 0, 2: 1 });
  });
});

describe('18+', () => {
  it('starts only when everybody has agreed; nobody is told who has not', () => {
    const table = new Table(3, { level: 2 });
    expect(table.start()).toBe('NOT_ALL_ADULTS');
    expect(table.send('p2', { type: 'confirmAdult' })).toBe('ok');
    expect(table.send('p2', { type: 'confirmAdult' })).toBe('ok'); // twice is still one
    table.send('p1', { type: 'confirmAdult' });
    expect(table.view('p1').game.adults).toEqual({ confirmed: 2, total: 3, mine: true });
    expect(table.view('p3').game.adults).toEqual({ confirmed: 2, total: 3, mine: false });
    expect(table.view(null).game.adults).toEqual({ confirmed: 2, total: 3, mine: false });
    expect(table.start()).toBe('NOT_ALL_ADULTS');
    table.send('p3', { type: 'confirmAdult' });
    expect(table.start()).toBe('ok');
  });

  it('another level asks again; a newcomer is asked, whoever left is not waited for', () => {
    const table = new Table(4, { level: 2 });
    for (const id of table.ids) table.send(id, { type: 'confirmAdult' });
    table.join('p5');
    expect(table.start()).toBe('NOT_ALL_ADULTS');
    table.leave('p5');
    expect(table.view().game.adults).toMatchObject({ confirmed: 4, total: 4 });
    table.change({ length: 'short' });
    expect(table.view().game.adults).toMatchObject({ confirmed: 4 });
    table.change({ level: 1 });
    expect(table.view().game.adults).toBeNull();
    expect(table.send('p2', { type: 'confirmAdult' })).toBe('INVALID_ACTION');
    table.change({ level: 2 });
    expect(table.view().game.adults).toMatchObject({ confirmed: 0, total: 4 });
  });

  it('lasts for the next trip', () => {
    const table = new Table(3, { level: 2, length: 'short' });
    for (const id of table.ids) table.send(id, { type: 'confirmAdult' });
    table.start();
    table.finish();
    expect(table.start()).toBe('ok');
  });
});

describe('the steps', () => {
  it('a whole trip: the intro, four cards with their reveals, the jokes at the end, the table; then the results', () => {
    const table = new Table(4, { length: 'short', whose: false, final: false });
    table.start();
    const kinds: string[] = [];
    while (table.view().phase === 'playing') {
      kinds.push(table.trip.step.kind);
      if (table.trip.step.kind === 'choice') table.answerAll();
      else expect(table.next()).toBe('ok');
    }
    const cards = ['intro', ...Array.from({ length: 4 }, () => ['choice', 'reveal']).flat()];
    // Writing, then two battles of four players.
    const jokes = ['choice', 'choice', 'reveal', 'choice', 'reveal'];
    expect(kinds).toEqual([...cards, ...jokes, 'table', ...cards, ...jokes, 'table']);
    expect(table.view().game).toMatchObject({ trip: null, results: { early: false, stops: 2, cards: 10 } });
    expect(table.send('p2', { type: 'toLobby' })).toBe('NOT_HOST');
    expect(table.send('p1', { type: 'toLobby' })).toBe('ok');
    expect(table.view().phase).toBe('lobby');
    expect(table.view().game.tripNumber).toBe(1);
  });

  it('a card ends when everybody has answered; until then an answer can be changed', () => {
    const table = onCard();
    table.answer('p1', 'p2');
    table.answer('p1', 'p3');
    table.answer('p2', 'p3');
    table.answer('p3', 'p3');
    expect(kind(table)).toBe('choice');
    expect(table.view().game.trip!.card).toMatchObject({ answered: { count: 3, total: 4 }, mine: 'p3' });
    table.answer('p4', 'p4');
    expect(kind(table)).toBe('reveal');
    expect((table.view().game.trip!.card as WhoVoteCard).votes).toEqual({ p1: 'p3', p2: 'p3', p3: 'p3', p4: 'p4' });
  });

  it('or when the time is over', () => {
    const table = onCard();
    table.answer('p1', 'p2');
    table.wait(24_999);
    expect(kind(table)).toBe('choice');
    table.wait(1);
    expect(kind(table)).toBe('reveal');
    expect(table.answer('p2', 'p1')).toBe('STEP_OVER');
  });

  it.each([
    ['vote', 4, 'normal', 25_000],
    ['vote', 10, 'normal', 33_000], // two seconds more for every name after the sixth
    ['vote', 4, 'calm', 37_500],
    ['vote', 4, 'fast', 17_500],
    ['hero', 10, 'normal', 30_000],
  ] as const)('%s, %i players, %s: %i ms', (type, players, pace, ms) => {
    const { step } = onCard(type, players, { pace }).view().game.trip!;
    expect(step.durationMs).toBe(ms);
    expect(step.endsAt! - onCard(type, players, { pace }).now).toBe(ms);
  });

  it('refuses what is not an answer, and an answer to another step', () => {
    const table = onCard();
    for (const bad of [undefined, null, 0, '', 'nobody', '__proto__', {}, ['p1']]) {
      expect(table.send('p1', { type: 'answer', step: table.trip.step.id, answer: bad }), String(bad)).toBe('INVALID_ANSWER');
    }
    expect(table.answer('p1', 'p2', 'old')).toBe('STEP_OVER');
    table.toCard('hero');
    for (const bad of [-1, 4, 1.5, NaN, '0', null]) {
      expect(table.send('p1', { type: 'answer', step: table.trip.step.id, answer: bad }), String(bad)).toBe('INVALID_ANSWER');
    }
    expect(table.send('p1', { type: 'castle' })).toBe('INVALID_ACTION');
  });
});

describe('"Next"', () => {
  it('is the host’s at once and everybody’s after 15 seconds', () => {
    const table = new Table();
    table.start();
    expect(table.next('p2')).toBe('TOO_EARLY');
    table.wait(14_000);
    expect(table.next('p2')).toBe('TOO_EARLY');
    table.wait(1000);
    expect(table.view().game.trip!.step.nextForAllAt).toBe(table.now);
    expect(table.next('p2')).toBe('ok');
    expect(kind(table)).toBe('choice');
    table.answerAll();
    expect(table.next('p1')).toBe('ok');
  });

  it('a second tap does not turn two screens, and a card is not skipped by it', () => {
    const table = onCard();
    expect(table.next()).toBe('TOO_EARLY');
    table.answerAll();
    const { id } = table.trip.step;
    expect(table.next('p1', id)).toBe('ok');
    expect(table.next('p1', id)).toBe('STEP_OVER');
    expect(table.view().game.trip!.card!.number).toBe(2);
  });

  it('nothing turns by itself while they talk', () => {
    const table = onCard();
    table.answerAll();
    table.wait(60 * 60_000);
    expect(kind(table)).toBe('reveal');
  });
});

describe('another question', () => {
  it('comes with no answers and the whole time, and nobody is told who asked', () => {
    const table = onCard();
    const first = table.view().game.trip!.card!.text;
    table.answer('p1', 'p2');
    table.wait(9000);
    expect(table.swap('p3')).toBe('ok');
    const { trip } = table.view('p1').game;
    expect(trip!.card).toMatchObject({ number: 1, swapped: true, mine: null, answered: { count: 0, total: 4 } });
    expect(trip!.card!.text).not.toBe(first);
    expect(trip!.step.endsAt).toBe(table.now + 25_000);
    const withoutMine = (id: string) => {
      const { game, ...room } = table.view(id);
      return JSON.stringify({ ...room, game: { ...game, trip: { ...game.trip, card: { ...game.trip!.card, swapUntil: 0 } } } });
    };
    expect(withoutMine('p1')).toBe(withoutMine('p2'));
    expect(withoutMine('p1')).toBe(withoutMine('p3'));
  });

  it('once a trip for each player, in the first 10 seconds', () => {
    const table = onCard();
    table.wait(11_000);
    expect(table.swap('p1')).toBe('SWAP_OVER');
    table.answerAll();
    table.next();
    expect(table.view('p1').game.trip!.card!.swapUntil).toBe(table.now + 10_000);
    expect(table.swap('p1')).toBe('ok');
    expect(table.view('p1').game.trip!.card!.swapUntil).toBeNull();
    expect(table.swap('p1')).toBe('SWAP_USED');
    // Another player still has theirs, and has 10 seconds from the new question.
    table.wait(9000);
    expect(table.swap('p2')).toBe('ok');
    table.answerAll();
    expect(table.swap('p3')).toBe('STEP_OVER');
    table.finish();
    table.start();
    table.toCard('vote');
    expect(table.swap('p1')).toBe('ok'); // a new trip, a new chance
  });

  it('keeps the hero, and the question does not come back this evening', () => {
    const table = onCard('hero');
    const { heroId, card } = table.trip.current!;
    const inPlan = table.trip.plan.flatMap((stop) => stop.cards.map((c) => c.id));
    expect(table.swap('p2')).toBe('ok');
    expect(table.trip.current!.heroId).toBe(heroId);
    expect(table.trip.current!.card.type).toBe('hero');
    expect(inPlan).not.toContain(table.trip.current!.card.id);
    expect(table.room.game.memory.seenCards).toContain(card.id);
  });
});

describe('every card there is', () => {
  it('comes with the name in its place, in the options too', () => {
    const table = onCard('hero');
    const { trip } = table;
    const heroCards = content.stops.flatMap((stop) => stop.cards).filter((card) => card.type === 'hero');
    expect(heroCards.some((card) => card.options.some((option) => option.includes('{hero}')))).toBe(true);
    for (const card of heroCards) {
      table.room = { ...table.room, game: { ...table.room.game, state: { phase: 'playing', trip: { ...trip, current: { ...trip.current!, card } } } } };
      expect(JSON.stringify(table.view().game.trip!.card).replace(/^{|}$/g, ''), card.id).not.toMatch(/\{\w/);
    }
  });
});

describe('the story', () => {
  it('goes on about whoever was chosen first at the last stop', () => {
    const table = onCard();
    table.answerAll('p3');
    table.playUntil((trip) => trip.position.stop === 1);
    const { trip } = table.view().game;
    const { intros } = content.stops.find((stop) => stop.title === trip!.stop.title)!;
    expect(trip!.intro).toBe(intros.find((intro) => 'needs' in intro)!.text.replace('{lastWinner}', 'P3'));
  });

  it('or tells the usual one if they have left', () => {
    const table = onCard();
    table.answerAll('p3');
    table.leave('p3');
    table.playUntil((trip) => trip.position.stop === 1);
    expect(table.view().game.trip!.intro).not.toMatch(/P3|\{/);
  });
});

describe('lost connections', () => {
  it('waits 15 seconds for a lost phone, then goes on without it', () => {
    const table = onCard();
    table.wait(1000);
    table.drop('p4');
    for (const id of ['p1', 'p2', 'p3']) table.answer(id, 'p1');
    table.wait(14_999);
    expect(kind(table)).toBe('choice');
    table.wait(1);
    expect(kind(table)).toBe('reveal');
  });

  it('a phone that is back in time is waited for as before', () => {
    const table = onCard();
    table.drop('p4');
    for (const id of ['p1', 'p2', 'p3']) table.answer(id, 'p1');
    table.wait(10_000);
    table.comeBack('p4');
    table.wait(10_000);
    expect(kind(table)).toBe('choice');
    table.answer('p4', 'p1');
    expect(kind(table)).toBe('reveal');
  });

  it('gone for long already: the next cards do not wait, and coming back it is in the game again', () => {
    const table = onCard();
    table.drop('p4');
    table.wait(20_000);
    for (const id of ['p1', 'p2', 'p3']) table.answer(id, 'p1');
    expect(kind(table)).toBe('reveal');
    table.next();
    table.comeBack('p4');
    for (const id of ['p1', 'p2', 'p3']) table.answer(id, 'p1');
    expect(kind(table)).toBe('choice');
    expect(who.keepsPlaces!(table.room.game)).toBe(true);
  });

  it('nobody is here: the time runs as usual', () => {
    const table = onCard();
    for (const id of table.ids) table.drop(id);
    table.wait(20_000);
    expect(kind(table)).toBe('choice');
    table.wait(5000);
    expect(kind(table)).toBe('reveal');
  });

  it('the hero is lost: the card is cancelled and the hero is back in the queue', () => {
    const table = onCard('hero', 5);
    const hero = table.trip.current!.heroId!;
    table.drop(hero);
    table.wait(15_000); // not the whole 30
    expect(table.view().game.trip).toMatchObject({ step: { kind: 'reveal' }, card: { cancelled: true, truth: null } });
    expect(table.trip.heroCounts[hero]).toBeUndefined();
    table.next();
    expect(table.trip.current!.heroId).not.toBe(hero);
  });

  it('the hero had answered before: the card counts', () => {
    const table = onCard('hero', 5);
    const hero = table.trip.current!.heroId!;
    table.answer(hero, 2);
    table.drop(hero);
    table.wait(16_000);
    expect(kind(table)).toBe('choice');
    for (const id of table.ids) if (id !== hero) table.answer(id, 1);
    expect(table.view().game.trip!.card).toMatchObject({ cancelled: false, truth: { answer: 2 } });
    expect(table.trip.heroCounts[hero]).toBe(1);
  });

  it('the hero gives no answer in time, or leaves: cancelled', () => {
    const late = onCard('hero');
    late.wait(30_000);
    expect(late.view().game.trip!.card).toMatchObject({ cancelled: true });
    const left = onCard('hero');
    left.answer(left.trip.current!.heroId!, 1);
    left.leave(left.trip.current!.heroId!);
    expect(left.view().game.trip!.card).toMatchObject({ cancelled: true });
    expect(left.next(left.room.hostId)).toBe('ok');
  });

  it('somebody else leaves: the rest are enough, and the name stays with the votes', () => {
    const table = onCard();
    for (const id of ['p1', 'p2', 'p3']) table.answer(id, 'p4');
    table.leave('p4');
    expect(kind(table)).toBe('reveal');
    const { card, names } = table.view().game.trip!;
    expect((card as WhoVoteCard).votes).toEqual({ p1: 'p4', p2: 'p4', p3: 'p4' });
    expect(names.p4).toBe('P4');
  });

  it('the host leaves: "Next" is the new host’s', () => {
    const table = new Table();
    table.start();
    table.leave('p1');
    expect(table.next('p3')).toBe('TOO_EARLY');
    expect(table.next('p2')).toBe('ok');
  });

  it('fewer than three are connected: a minute to come back, then the results', () => {
    const table = onCard('vote', 4);
    table.answerAll();
    table.drop('p3');
    expect(table.view().game.trip!.endsWithoutPlayersAt).toBeNull();
    table.drop('p4');
    expect(table.view().game.trip!.endsWithoutPlayersAt).toBe(table.now + 60_000);
    table.wait(59_000);
    table.comeBack('p3');
    expect(table.view().game.trip!.endsWithoutPlayersAt).toBeNull();
    table.wait(120_000);
    expect(kind(table)).toBe('reveal');
    table.drop('p3');
    table.wait(60_000);
    expect(table.view().game.results).toMatchObject({ early: true, stops: 0, cards: 1 });
  });

  it('fewer than three are left: the results at once', () => {
    const table = onCard('vote', 3);
    table.leave('p2');
    expect(table.view()).toMatchObject({ phase: 'results', game: { results: { early: true, stops: 0, cards: 0 } } });
  });
});

describe('secrets', () => {
  it('while they answer, a phone gets only how many have, and its own answer', () => {
    const table = onCard();
    table.answer('p2', 'p3');
    const card = table.view('p1').game.trip!.card as WhoVoteCard;
    expect(card).toMatchObject({ votes: null, mine: null, answered: { count: 1, total: 4 } });
    // The copies of two players who have not answered are the same, whoever has.
    expect(table.view('p1').game).toEqual(table.view('p4').game);
    const other = onCard();
    other.answer('p3', 'p4');
    expect(other.view('p1').game).toEqual(table.view('p1').game);
  });

  it('nobody but the hero knows whether the hero has answered, and what', () => {
    const [a, b] = [onCard('hero'), onCard('hero')];
    const hero = a.trip.current!.heroId!;
    const guesser = a.ids.find((id) => id !== hero)!;
    const watcher = a.ids.find((id) => id !== hero && id !== guesser)!;
    a.answer(hero, 3);
    b.answer(guesser, 1);
    expect(a.view(watcher).game).toEqual(b.view(watcher).game);
    expect(a.view(hero).game.trip!.card).toMatchObject({ mine: 3 });
  });

  it('a spectator sees no more than a player who has not answered', () => {
    const table = onCard();
    table.answer('p2', 'p3');
    expect(table.view(null).game.trip!.card).toMatchObject({ votes: null, mine: null, swapUntil: null });
  });
});
