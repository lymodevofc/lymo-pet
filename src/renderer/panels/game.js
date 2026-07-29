/*
 * game.js - rock paper scissors against the pet.
 *
 * The three signs are hand-authored 12x12 pixel maps rather than glyphs or
 * emoji, so they sit next to the sprite without looking imported from another
 * program. Wins and losses go into settings, and the pet reacts out on the
 * desktop through petSay().
 */
(function () {
  const PALETTE = {
    '#': '#241c2c',
    L: '#b9bec6',
    m: '#8b929c',
    d: '#5d646e',
    W: '#f4f4ec',
    i: '#98a2b8',
    b: '#d5dbe4',
    g: '#c8443f',
  };

  const ART = {
    rock: [
      '............',
      '....####....',
      '..##LLLm##..',
      '.#LLLmmmm#..',
      '#LLmmmmmdd#.',
      '#Lmmmmmddd#.',
      '#mmmmmdddd#.',
      '#mmmmddddd#.',
      '.#mmdddddd#.',
      '..##dddd##..',
      '....####....',
      '............',
    ],
    paper: [
      '............',
      '..########..',
      '..#WWWWWW#..',
      '..#WiiiiW#..',
      '..#WWWWWW#..',
      '..#WiiiiW#..',
      '..#WWWWWW#..',
      '..#WiiiiW#..',
      '..#WWWWWW#..',
      '..########..',
      '............',
      '............',
    ],
    scissors: [
      '............',
      '.#b#....#b#.',
      '.#b#....#b#.',
      '..#b#..#b#..',
      '...#b##b#...',
      '....#bb#....',
      '....#gg#....',
      '...#g##g#...',
      '..#g#..#g#..',
      '..#g#..#g#..',
      '..##....##..',
      '............',
    ],
  };

  const MOVES = ['rock', 'paper', 'scissors'];
  const LABEL = { rock: 'Rock', paper: 'Paper', scissors: 'Scissors' };
  // What each move beats.
  const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

  /** Paints a 12x12 map onto a canvas of the same logical size. */
  function paint(canvas, move) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const art = ART[move];
    if (!art) return;
    art.forEach((line, y) => {
      for (let x = 0; x < line.length; x++) {
        const colour = PALETTE[line[x]];
        if (!colour) continue;
        ctx.fillStyle = colour;
        ctx.fillRect(x, y, 1, 1);
      }
    });
  }

  const youCv = document.getElementById('you');
  const themCv = document.getElementById('them');
  const verdict = document.getElementById('verdict');
  const scoreEl = document.getElementById('score');
  const choices = document.getElementById('choices');

  let stats = { wins: 0, losses: 0, draws: 0 };
  let busy = false;

  function renderScore() {
    scoreEl.textContent = `${stats.wins}W · ${stats.losses}L · ${stats.draws}D`;
  }

  function setVerdict(text, kind) {
    verdict.textContent = text;
    verdict.classList.remove('win', 'lose', 'draw');
    if (kind) verdict.classList.add(kind);
  }

  function play(move) {
    if (busy) return;
    busy = true;
    choices.classList.add('thinking');

    paint(youCv, move);
    setVerdict('…', null);

    // A beat of suspense before the reveal - instant results feel rigged.
    let shuffles = 0;
    const roll = setInterval(() => {
      paint(themCv, MOVES[shuffles % MOVES.length]);
      shuffles += 1;
      if (shuffles < 6) return;

      clearInterval(roll);
      const theirs = MOVES[(Math.random() * MOVES.length) | 0];
      paint(themCv, theirs);
      resolve(move, theirs);
      busy = false;
      choices.classList.remove('thinking');
    }, 90);
  }

  function resolve(mine, theirs) {
    if (mine === theirs) {
      stats.draws += 1;
      setVerdict('Draw', 'draw');
      window.lymo.petSay(window.LymoPhrases.context('gameDraw'));
    } else if (BEATS[mine] === theirs) {
      stats.wins += 1;
      setVerdict('You win', 'win');
      // The pet lost, so it is the pet that grumbles.
      window.lymo.petSay(window.LymoPhrases.context('gameLose'));
    } else {
      stats.losses += 1;
      setVerdict('Pet wins', 'lose');
      window.lymo.petSay(window.LymoPhrases.context('gameWin'), 'happy');
    }
    renderScore();
    window.lymo.setSettings({ gameStats: stats });
  }

  // ------------------------------------------------------------------ wire

  MOVES.forEach((move) => {
    const b = document.createElement('button');
    const cv = document.createElement('canvas');
    cv.width = 12;
    cv.height = 12;
    paint(cv, move);
    b.appendChild(cv);

    const label = document.createElement('span');
    label.textContent = LABEL[move];
    b.appendChild(label);

    b.addEventListener('click', () => play(move));
    choices.appendChild(b);
  });

  document.getElementById('close').addEventListener('click', () => window.lymo.closeWindow());
  document.getElementById('reset').addEventListener('click', () => {
    stats = { wins: 0, losses: 0, draws: 0 };
    renderScore();
    window.lymo.setSettings({ gameStats: stats });
  });

  window.lymo.getSettings().then((s) => {
    stats = { wins: 0, losses: 0, draws: 0, ...(s && s.gameStats) };
    renderScore();
  });

  setVerdict('vs', null);
  renderScore();
}());
