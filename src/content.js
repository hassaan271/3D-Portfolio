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

export const projects = [
  { slug: 'krishimitra', name: 'KrishiMitra', summary: null, role: null, stack: [], live: null, github: null },
  { slug: 'indiauncovered', name: 'IndiaUncovered', summary: null, role: null, stack: [], live: null, github: null },
  { slug: 'skinora', name: 'Skinora', summary: null, role: null, stack: [], live: null, github: null },
  { slug: 'iccmm-2026', name: 'ICCMM-2026', summary: null, role: null, stack: [], live: null, github: null },
];

// Video work. Every category points at the one clip we have until the real cuts exist.
export const films = [
  { id: 'commercial', label: 'Commercial', src: '/video/film.mp4', title: 'Commercial work' },
  { id: 'brand', label: 'Brand', src: '/video/film.mp4', title: 'Brand films' },
  { id: 'reels', label: 'Reels', src: '/video/film.mp4', title: 'Reels' },
];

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
