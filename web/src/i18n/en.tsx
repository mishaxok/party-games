import {
  MAX_COMPANIES_PER_OWNER,
  MAX_COMPANY_NAME_LENGTH,
  MAX_CUSTOM_SETS,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
} from '@party/shared';
import { countEn } from './plural';
import type { Texts } from './ru';

const NO_RESPONSE = 'The server didn’t answer — try again';
const NOT_IN_ROOM = 'You are no longer in the room — join again';

export const en: Texts = {
  spy: 'Spy',
  cancel: 'Cancel',
  close: 'Close',
  loading: 'Loading…',
  you: '(you)',
  host: 'Host',
  offlinePlace: 'Offline — their place is kept',
  leaveRoom: 'Leave the room',
  location: 'Location',
  word: 'Word',
  category: 'Category',

  site: {
    title: 'Site settings',
    about: 'Only for you, on this phone. The host chooses the game settings in the room.',
    language: 'Language',
    colours: 'Colours',
    themes: { violet: 'Violet', newyear: 'New Year', ocean: 'Ocean', sunset: 'Sunset', neon: 'Neon' },
    background: 'Background',
    schemes: { auto: 'Auto', light: 'Light', dark: 'Dark' },
    autoHint: 'Light or dark, like your phone.',
    done: 'Done',
    reset: 'Reset settings',
  },

  home: {
    name: 'Your name',
    namePlaceholder: 'Name or nickname',
    code: 'Room code',
    join: 'Join the room',
    create: 'Create a room',
    packs: 'My packs — your own locations and words',
  },

  connection: {
    returning: (code) => `Returning to room ${code}…`,
    updating: 'The server is updating — you can play again in a minute',
    lostInRoom: 'No connection — reconnecting, your place is kept…',
    lost: 'No connection to the server…',
    roomClosed: 'The room has closed — create a new one or join by a code',
    otherTab: 'The game is open in another tab or on another device',
  },

  lobby: {
    companyCode: 'Your group’s code — it never changes',
    code: 'Room code',
    qr: (code) => `QR code to join room ${code}`,
    scan: 'Point your phone camera to join',
    share: 'Share the link',
    shareCopied: 'Link copied ✅',
    shareFailed: 'That didn’t work — copy the link below',
    invite: (code) => `Join room ${code}`,
    players: 'Players',
    start: 'Start the round',
    startNew: 'Start a new round',
    waitPlayers: (missing) => `Waiting for at least ${countEn(missing, 'more player', 'more players')}`,
    ready: 'Everyone here? Tap “Start”',
    waitHost: 'Waiting for the host to start the round',
    stats: 'Group statistics',
  },

  settings: {
    title: 'Settings',
    hostOnly: 'The host chooses the settings 👑',
    mode: 'Mode',
    modes: { locations: 'Locations', words: 'Words' },
    modeHint: {
      locations: 'Civilians know the location and their role in it.',
      words: 'Civilians know the word.',
    },
    game: 'Game',
    how: 'How we play',
    live: 'In person',
    online: 'Online',
    liveHint: 'Ask questions out loud and pass the turn with a tap.',
    onlineHint: 'Write questions and answers in the game: good for video calls.',
    difficulty: 'Difficulty',
    difficultyForSpy: 'Difficulty for the spy',
    difficulties: { easy: 'Easy', normal: 'Normal', hard: 'Hardcore' },
    round: 'Round',
    roundLength: 'Round length',
    minutes: (n) => `${n} min`,
    sets: { locations: 'Location sets', words: 'Word packs' },
    total: (n) => `${n} in total`,
    groups: { everyday: 'Around us', world: 'The world', culture: 'Culture and leisure', games: 'Games', faraway: 'Far and unusual' },
    selectAll: 'Select all',
    selectNone: 'Clear all',
    myPacks: 'My packs',
    noOwn: { locations: 'No locations of your own yet.', words: 'No word packs of your own yet.' },
    createPack: 'Create your own pack',
    createPackThen: ' — it will appear here.',
    openPacks: 'Open “My packs”',
    packsFailed: 'Couldn’t load your packs',
  },

  company: {
    label: 'Group',
    pinTitle: 'Play often? 🏠',
    pinAbout: (code) => (
      <>
        Pin the room: the code <b>{code}</b> stays with your group, come back by it any day.
      </>
    ),
    name: 'Group name',
    namePlaceholder: 'For example, Friday Crew',
    pin: 'Pin',
    pinRoom: 'Pin the room',
    mineTitle: 'Your group 🏠',
    mineAbout: 'You own this group: the code is yours until you delete it.',
    confirm: 'Confirm deletion',
    deleteQuestion: (name) =>
      `Delete “${name}” with all its statistics? This can’t be undone. You can finish playing now, but then the code will stop working.`,
    deleteYes: 'Yes, delete',
    delete: 'Delete the group',
  },

  card: {
    label: 'Your card: hold to look',
    hold: 'Hold your finger to look',
    release: 'Let go and the card closes',
    spy: 'You are the spy',
    spyAbout: {
      locations: 'Everyone knows where you are, except you.',
      words: 'Everyone knows the word, except you.',
    },
    scroll: 'Keep holding and slide your finger up to scroll',
    choices: { locations: 'Possible locations:', words: 'Possible words:' },
    noHints: 'No hints — listen to the questions and answers.',
    role: 'Your role',
    missing: 'Your card didn’t arrive — ask the host to start the round again',
    secret: 'Don’t show your card to others.',
  },

  game: {
    round: (n) => `Round ${n}`,
    timeUp: 'Time is up! ⏰',
    discuss: 'Discuss who the spy is',
    whoIsSpy: 'Who is the spy?',
    voteHint: (votes, players) =>
      `To accuse someone you need ${countEn(votes, 'vote')} out of ${players}. Tap again to take your vote back.`,
    votes: (n) => countEn(n, 'vote'),
    asksNow: 'Asking now',
    vote: 'Spy?',
    myVote: 'My vote ✓',
    confirmVote: (name) => `Vote that ${name} is the spy?\nIf most players agree, the round ends.`,
    guess: { locations: 'I’m the spy — name the location', words: 'I’m the spy — name the word' },
    confirmGuess: (answer) => `Say “${answer}”? You only get one try.`,
    end: 'End the round without a decision',
    confirmEnd: 'End the round without a decision?\nThe spy wasn’t found, so the spy wins.',
  },

  turn: {
    label: 'Whose turn',
    first: 'Asks first',
    now: 'Asking now',
    youFirst: 'You ask first! 🎤',
    you: 'Your turn to ask! 🎤',
    askAloud: 'Ask a question and tap who you asked:',
    notBack: (name) => `${name} has just asked you — you can’t ask them right back.`,
  },

  online: {
    label: 'Questions and answers',
    feed: 'Feed',
    empty: 'No questions yet — the asker goes first.',
    waiting: 'waiting for an answer…',
    noAnswer: 'no answer',
    answerTo: (name) => `${name} is asking you — answer`,
    answer: 'Answer',
    waitsFor: (asker, target) => (
      <>
        <b>{asker}</b> is waiting for an answer from <b>{target}</b>
      </>
    ),
    whom: 'Who will you ask?',
    whomLabel: 'Who to ask',
    questionFor: (name) => `Question for ${name}`,
    ask: 'Ask',
  },

  guess: {
    label: { locations: 'Name the location', words: 'Name the word' },
    title: { locations: 'Where are we? 🕵️', words: 'What’s the word? 🕵️' },
    about: 'Guess right and you win. Guess wrong and the civilians win. You get one try.',
    answer: 'Your answer',
    hint: 'Capital or small letters — it doesn’t matter.',
    submit: 'Say it',
  },

  results: {
    title: (n) => `Round ${n} results`,
    spyWon: 'The spy won 🕵️',
    civiliansWon: 'The civilians won 🎉',
    caught: 'Most players found the spy',
    wrongAccusation: (name) => `A civilian was accused: ${name}`,
    guessed: {
      locations: (guess) => `The spy guessed the location: “${guess}”`,
      words: (guess) => `The spy guessed the word: “${guess}”`,
    },
    missed: (guess) => `The spy got it wrong and said “${guess}”`,
    noDecision: 'The spy was never found',
    teamWon: 'Your team won! 🏆',
    teamLost: 'Your team lost 😔',
    whoVoted: 'Who voted for whom',
    didNotVote: 'didn’t vote',
    again: 'Another round',
    needPlayers: (missing) => `A new round needs ${countEn(missing, 'more player', 'more players')}`,
    toLobby: 'To the lobby — change settings',
    waitHost: 'Waiting for the host to start a new round',
  },

  rules: {
    title: 'How to play',
    inThisRoom: 'In this room',
    page: (n, total) => `Card ${n} of ${total}`,
    back: 'Back',
    next: 'Next',
    done: 'Got it, let’s play!',
    spySees: {
      locations: {
        both: 'The spy sees the list of locations and the category of the secret one.',
        list: 'The spy sees the list of locations.',
        category: 'The spy sees the category of the secret location and types the answer.',
        nothing: 'The spy sees nothing and types the location.',
      },
      words: {
        both: 'The spy sees the list of words and the category of the word.',
        list: 'The spy sees the list of words.',
        category: 'The spy sees the category of the word and types the answer.',
        nothing: 'The spy sees nothing and types the word.',
      },
    },
    spyTitle: 'One of you is the spy',
    spyText: {
      locations:
        'Everyone gets the same location and a role in it. The spy only gets “You are the spy” and tries to work out where everyone is.',
      words: 'Everyone gets the same word. The spy only gets “You are the spy” and tries to work out which word it is.',
    },
    lookTitle: 'Look at your card in secret',
    lookText: 'Hold your finger on the card and it opens. Let go and it closes. Don’t show it to anyone.',
    liveTitle: 'Take turns asking out loud',
    liveText:
      'The game picks who goes first. Ask aloud and tap the player you asked: now it’s their turn. You can’t ask right back.',
    onlineTitle: 'Take turns writing questions',
    onlineText:
      'The game picks who goes first. Choose a player and write a question; they answer, and it’s their turn. You can’t ask right back.',
    voteTitle: 'Vote for a suspect',
    voteText:
      'You can vote at any moment. Most players caught the spy — the civilians win. Accused a civilian — the spy wins.',
    difficultyTitle: (difficulty) => `Difficulty: ${difficulty}`,
    oneTry: {
      locations: { list: 'Naming the location', type: 'Typing the location' },
      words: { list: 'Naming the word', type: 'Typing the word' },
    },
    oneTryRest: 'works once, at any moment: right — the spy wins, wrong — the civilians win.',
  },

  errors: {
    room: {
      INVALID_NAME: `Enter a name (up to ${MAX_NAME_LENGTH} characters)`,
      INVALID_CODE: 'A room code is 4 Latin letters',
      ROOM_NOT_FOUND: 'Room not found — check the code',
      ROOM_FULL: `The room already has ${MAX_PLAYERS} players`,
      NAME_TAKEN: 'This name is already taken in the room',
      GAME_IN_PROGRESS: 'A round is already on in this room — wait until it ends',
      SESSION_NOT_FOUND: 'You are no longer in this room — join again',
      NO_RESPONSE,
    },
    pin: {
      NOT_IN_ROOM,
      NOT_HOST: 'Only the host can pin the room',
      ALREADY_PINNED: 'The room is already pinned',
      INVALID_COMPANY_NAME: `Enter a name (up to ${MAX_COMPANY_NAME_LENGTH} characters)`,
      TOO_MANY_COMPANIES: `You already have ${countEn(MAX_COMPANIES_PER_OWNER, 'group')} — that’s the limit`,
      NO_RESPONSE,
    },
    deleteCompany: {
      NOT_IN_ROOM,
      NOT_PINNED: 'The group is already gone',
      NOT_OWNER: 'Only the owner can delete the group',
      NO_RESPONSE,
    },
    settings: {
      NOT_IN_ROOM,
      NOT_HOST: 'Only the host changes the settings',
      INVALID_SETTINGS: 'At least one set is needed',
      GAME_IN_PROGRESS: 'Settings can’t change during a round',
      PACK_NOT_FOUND: 'Pack not found — it may have been deleted',
      TOO_MANY_PACKS: `A room can take up to ${MAX_CUSTOM_SETS} of your own packs`,
      NO_RESPONSE,
    },
    game: {
      NOT_IN_ROOM,
      NOT_HOST: 'Only the host can do this',
      NOT_ENOUGH_PLAYERS: `At least ${countEn(MIN_PLAYERS, 'player is', 'players are')} needed`,
      GAME_IN_PROGRESS: 'The round is already on',
      NO_GAME: 'The round is already over',
      NO_RESULTS: 'The results are already gone',
      NOT_SPY: 'You are not the spy 🙂 This button is for the spy',
      INVALID_VOTE: 'You can’t vote for this player',
      INVALID_GUESS: 'That didn’t work — name a location from the list or type the word',
      NOT_YOUR_TURN: 'Another player is asking now',
      INVALID_TARGET: 'You can’t ask this player now',
      NOT_IN_THIS_MODE: 'That doesn’t work in this mode',
      INVALID_TEXT: `Write something — up to ${MAX_MESSAGE_LENGTH} characters`,
      AWAITING_ANSWER: 'Wait for the answer to your question first',
      NOT_ASKED: 'Nobody is asking you now',
      TOO_FAST: 'Not so fast — wait a couple of seconds',
      FEED_FULL: 'There are too many questions in this round already',
      NO_RESPONSE,
    },
  },
};
