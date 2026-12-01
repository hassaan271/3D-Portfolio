// All copy shown on the site lives here.
// Rule from the design bible: screen copy states only facts Hassaan has confirmed.
// Anything marked TODO is a placeholder waiting for his confirmation; fields left
// as null are hidden in the UI instead of being filled with invented text.

export const person = {
  first: 'Mohammed',
  last: 'Hassaan Ghayas',
  short: 'HASSAAN',
  monogram: 'MHG',
  roles: ['Developer', 'Designer', 'Filmmaker', 'Speaker'], // TODO confirm the four roles
  email: 'hassaanmohammed241@gmail.com',
  availability: 'Open to projects and collaborations', // TODO confirm wording
  socials: [
    { label: 'GitHub', href: '#' }, // TODO
    { label: 'LinkedIn', href: '#' }, // TODO
    { label: 'Instagram', href: 'https://www.instagram.com/p/De8sTQqmLZx/?avpt=MzRlODBiNWFlZA==' },
  ],
};

// ---------------------------------------------------------------- projects
// Every project lives in this one list. To add one, copy the template, fill what you know and
// leave the rest null: nothing else in the code needs to change.
//
// Every project becomes a card in The Deck, dealt around the car in the Code chapter, and a card in
// the full index at #/work (with a Built / Building filter). Any number of projects works.
//   featured: true  -> dealt first (featured projects in list order, then the rest)
//   status          -> 'built' | 'building' | null   (null hides the chip)
//   cover           -> optional image for the project page header; without one the page uses the
//                      card's own generated desert painting
//
//   { slug: 'my-app', name: 'My App', status: 'building', year: 2026, kind: 'Web app',
//     summary: null, role: null, stack: [], live: null, github: null, cover: null, featured: false },
export const projects = [
  { slug: 'krishimitra', name: 'KrishiMitra', status: null, year: null, kind: null, summary: null, role: null, stack: [], live: null, github: null, cover: null, featured: true },
  { slug: 'indiauncovered', name: 'IndiaUncovered', status: null, year: null, kind: null, summary: null, role: null, stack: [], live: null, github: null, cover: null, featured: true },
  { slug: 'skinora', name: 'Skinora', status: null, year: null, kind: null, summary: null, role: null, stack: [], live: null, github: null, cover: null, featured: true },
  { slug: 'iccmm-2026', name: 'ICCMM-2026', status: null, year: null, kind: null, summary: null, role: null, stack: [], live: null, github: null, cover: null, featured: true },
  // summary from the live site's own copy; status, year, role and stack still to confirm
  { slug: 'exoverse', name: 'ExoVerse', status: null, year: null, kind: 'Web app', summary: 'Explore worlds beyond our solar system: distant planets and planetary systems, built on real NASA Exoplanet Archive data with AI-powered scientific exploration.', role: null, stack: [], live: 'https://exoverse-bay.vercel.app/', github: null, cover: null, featured: false },
];

// derived (do not edit): the order the cards are dealt in
export const deckProjects = [...projects.filter((p) => p.featured), ...projects.filter((p) => !p.featured)];
export const STATUS_LABEL = { built: 'Built', building: 'Building' };

// Video work. Every category points at the one clip we have until the real cuts exist.
//   instagram -> the film page plays it through Instagram's own embed (no download needed)
//   screen    -> a local copy (mp4, ideally under ~4 MB) that plays on the drive-in screen in the
//                camera chapter; Instagram video can't be streamed into the 3D scene directly
export const films = [
  { id: 'commercial', label: 'Commercial', src: '/video/film.mp4', title: 'Commercial work' },
  { id: 'brand', label: 'Brand', src: '/video/film.mp4', title: 'Brand films' },
  { id: 'reels', label: 'Reels', src: null, title: 'Reels', instagram: 'https://www.instagram.com/reel/De_zuUlMTbM/', screen: '/video/reel.mp4' },
];
/** The film shown on the drive-in screen (and opened by clicking it). */
export const screenFilm = films.find((f) => f.screen) ?? null;

export const orgs = [
  { org: 'NSS MJCET', role: 'Governing Body · Chief of External Affairs' },
  { org: 'NSS', role: 'MJCET' },
  { org: 'E-Cell', role: 'MJCET' },
  { org: 'ACM', role: 'MJCET' },
  { org: 'Hackathons', role: 'Competitor' },
  { org: 'Client work', role: 'Freelance' },
];

// TODO confirm all three skill lists.
export const skills = {
  technology: ['Web development', 'UI design', 'Wireframing', 'Prototyping', '3D web'],
  creative: ['Cinematography', 'Video editing', 'Commercials', 'Brand films', 'Reels'],
  leadership: ['External affairs', 'Partnerships', 'Event management', 'Team leadership', 'Public speaking'],
};

export const chapters = [
  { id: 'arrival', num: '00', name: 'Arrival', vh: 0 },
  { id: 'drive', num: '—', name: 'The drive', vh: 160 },
  { id: 'code', num: '01', name: 'Code', vh: 290 },
  { id: 'camera', num: '02', name: 'Camera', vh: 490 },
  { id: 'together', num: '03', name: 'Together', vh: 620 },
  { id: 'finale', num: '04', name: 'Finale', vh: 790 },
];

export const tickerLines = {
  facts: [
    person.roles.join(' · '),
    ...orgs.map((o) => `${o.org} — ${o.role}`),
    ...projects.map((p) => p.name),
  ],
};
