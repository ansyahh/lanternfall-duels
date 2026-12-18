// Lanternfall Duels — card pool, suits and keepers.
// Every name, creature and rule here is original to this game.
//
// Suits form a wheel: Ember scorches Leaf, Leaf drinks Tide, Tide douses
// Ember. Star stands outside the wheel: it never gains the clash bonus,
// but Star cards arrive wrapped in a point of shield.

export const SUITS = {
  ember: { label: 'Ember', color: '#ff7a3c', deep: '#8a2c12', beats: 'leaf' },
  tide:  { label: 'Tide',  color: '#39b8d8', deep: '#14506e', beats: 'ember' },
  leaf:  { label: 'Leaf',  color: '#7ec850', deep: '#2e5c1e', beats: 'tide' },
  star:  { label: 'Star',  color: '#ffd94d', deep: '#7a5a10', beats: null },
};

// kind drives the little geometric portrait drawn on the card face.
export const CARDS = [
  // --- Ember allies ---
  { id: 'cinder-kite',   name: 'Cinder Kite',    suit: 'ember', cost: 1, type: 'ally', power: 2, health: 1, kind: 'kite',
    text: 'Swift: strikes first in a clash.', ability: 'swift' },
  { id: 'kiln-imp',      name: 'Kiln Imp',       suit: 'ember', cost: 2, type: 'ally', power: 3, health: 2, kind: 'imp',
    text: 'On play: spark the enemy keeper for 1.', ability: 'spark' },
  { id: 'ash-fox',       name: 'Ash Fox',        suit: 'ember', cost: 3, type: 'ally', power: 4, health: 3, kind: 'fox',
    text: 'Thorns: attackers take 1 back.', ability: 'thorns' },
  { id: 'furnace-boar',  name: 'Furnace Boar',   suit: 'ember', cost: 5, type: 'ally', power: 6, health: 5, kind: 'boar',
    text: 'On play: spark the enemy keeper for 2.', ability: 'spark2' },
  // --- Tide allies ---
  { id: 'tide-moth',     name: 'Tide Moth',      suit: 'tide', cost: 1, type: 'ally', power: 1, health: 3, kind: 'moth',
    text: 'On play: draw a card.', ability: 'draw' },
  { id: 'lantern-eel',   name: 'Lantern Eel',    suit: 'tide', cost: 2, type: 'ally', power: 2, health: 4, kind: 'eel',
    text: 'Guard: arrives with 2 shield.', ability: 'guard' },
  { id: 'mist-heron',    name: 'Mist Heron',     suit: 'tide', cost: 3, type: 'ally', power: 3, health: 4, kind: 'heron',
    text: 'On play: mend your keeper for 3.', ability: 'mend' },
  { id: 'harbour-whale', name: 'Harbour Whale',  suit: 'tide', cost: 5, type: 'ally', power: 5, health: 8, kind: 'whale',
    text: 'Guard: arrives with 3 shield.', ability: 'guard3' },
  // --- Leaf allies ---
  { id: 'mossback-cub',  name: 'Mossback Cub',   suit: 'leaf', cost: 1, type: 'ally', power: 1, health: 4, kind: 'cub',
    text: 'Thorns: attackers take 1 back.', ability: 'thorns' },
  { id: 'bramble-owl',   name: 'Bramble Owl',    suit: 'leaf', cost: 2, type: 'ally', power: 3, health: 3, kind: 'owl',
    text: 'On play: your allies gain +1 health.', ability: 'grow' },
  { id: 'orchard-golem', name: 'Orchard Golem',  suit: 'leaf', cost: 4, type: 'ally', power: 4, health: 7, kind: 'golem',
    text: 'Guard: arrives with 2 shield.', ability: 'guard' },
  { id: 'elder-willow',  name: 'Elder Willow',   suit: 'leaf', cost: 5, type: 'ally', power: 4, health: 9, kind: 'willow',
    text: 'On play: mend your keeper for 4.', ability: 'mend4' },
  // --- Star allies ---
  { id: 'starling-page', name: 'Starling Page',  suit: 'star', cost: 1, type: 'ally', power: 2, health: 2, kind: 'page',
    text: 'Star: arrives with 1 shield.', ability: 'starshield' },
  { id: 'comet-cat',     name: 'Comet Cat',      suit: 'star', cost: 3, type: 'ally', power: 4, health: 3, kind: 'cat',
    text: 'Swift: strikes first in a clash.', ability: 'swift' },
  { id: 'astrolabe-fox', name: 'Astrolabe Fox',  suit: 'star', cost: 4, type: 'ally', power: 4, health: 5, kind: 'fox',
    text: 'On play: gain 1 lantern this round.', ability: 'energy' },
  { id: 'dawn-warden',   name: 'Dawn Warden',    suit: 'star', cost: 6, type: 'ally', power: 7, health: 7, kind: 'warden',
    text: 'Guard: arrives with 3 shield.', ability: 'guard3' },
  // --- Spells ---
  { id: 'ember-volley',  name: 'Ember Volley',   suit: 'ember', cost: 2, type: 'spell', kind: 'volley',
    text: 'Deal 3 to the enemy in a lane (or their keeper).', ability: 'volley' },
  { id: 'tides-favour',  name: "Tide's Favour",  suit: 'tide', cost: 2, type: 'spell', kind: 'wave',
    text: 'Draw 2 cards and mend 2.', ability: 'favour' },
  { id: 'sudden-bloom',  name: 'Sudden Bloom',   suit: 'leaf', cost: 3, type: 'spell', kind: 'bloom',
    text: 'Your allies gain +1 power and +2 health.', ability: 'bloom' },
  { id: 'starfall',      name: 'Starfall',       suit: 'star', cost: 4, type: 'spell', kind: 'starfall',
    text: 'Deal 2 to every enemy ally.', ability: 'starfall' },
  { id: 'lantern-rite',  name: 'Lantern Rite',   suit: 'star', cost: 1, type: 'spell', kind: 'rite',
    text: 'Gain 2 lanterns this round, mend 2.', ability: 'rite' },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

// A 26-card duelling deck: pairs of the cheap friends, single copies of
// the big finishers and spells, so every draw asks a real question.
export function buildDeck(rng) {
  const recipe = [
    'cinder-kite', 'cinder-kite', 'kiln-imp', 'kiln-imp', 'ash-fox', 'furnace-boar',
    'tide-moth', 'tide-moth', 'lantern-eel', 'lantern-eel', 'mist-heron', 'harbour-whale',
    'mossback-cub', 'mossback-cub', 'bramble-owl', 'bramble-owl', 'orchard-golem', 'elder-willow',
    'starling-page', 'starling-page', 'comet-cat', 'astrolabe-fox', 'dawn-warden',
    'ember-volley', 'tides-favour', 'sudden-bloom', 'starfall', 'lantern-rite',
  ];
  const deck = recipe.map((id, i) => ({ ...CARD_BY_ID[id], uid: `${id}-${i}` }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export const LANES = [
  { name: 'The Harbour', hint: 'Clash survivors here mend 2.', bonus: 'mend' },
  { name: 'The Rooftops', hint: 'Hit a keeper from here: draw 1.', bonus: 'draw' },
  { name: 'The Observatory', hint: 'Allies here clash at +1 power.', bonus: 'power' },
];

export const KEEPERS = [
  { name: 'Pell, Dockside Riddler', life: 20, shield: 0, blurb: '“Mind the tide, mind the flame.”' },
  { name: 'Sister Bramble', life: 23, shield: 2, blurb: '“The orchard keeps what it catches.”' },
  { name: 'The Last Lamplighter', life: 26, shield: 4, blurb: '“One lantern left. Come and take it.”' },
];

export const BOONS = [
  { id: 'wick', name: 'Bright Wick', text: '+1 lantern every round for the rest of the night.' },
  { id: 'satchel', name: 'Deep Satchel', text: 'Draw 1 extra card every round.' },
  { id: 'edge', name: 'Gilded Edge', text: 'Your allies clash at +1 power.' },
  { id: 'hearth', name: 'Warm Hearth', text: 'Mend 8 now and raise your life total by 4.' },
];
