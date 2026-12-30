// Username cases shared in substance by the Worker and the website tests.
export const PASS = [
  'Peterson', 'Petra', 'Dory', 'Pete', 'Modern', 'Thank You', 'Mike', 'JennaB', 'Satoshi', 'Ana Maria', 'Zoë', 'CryptoKing22',
  'Cassidy', 'Scunthorpe', 'Dickens', 'Hancock',
  'Nigel', 'NightOwl', 'Titus', 'Tito', 'Phoebe', 'Japan', 'Nigeria', 'Niger',
  'Dickson', 'Helper', 'Assam', 'Aryana', 'Marica',
  'Classic', 'Class', 'Assessment', 'Peacock', 'Therapist', 'Grape', 'Raccoon',
  'Yamashita', 'Matsushita', 'Shiitake', 'Snigger', 'Satoshi Turbo',
  'Jewish', 'Jew', 'Gay', 'Muslim', 'Black', 'White', 'Trans',
  'José', 'Zoë'.normalize('NFD'), '李小龍', 'محمد', 'Søren',
  'Ana.Maria', 'Mike_22', 'Ana-Maria', '_Mike_', '.Jenna', '123',
  'Mike88', 'xQz', 'ABC', 'ABCDEFGHIJKLMNOP'
];
export const BLOCK = [
  'fuck', 'FUCK', 'fuuuuck', 'f u c k', 'f.u.c.k', 'f_u_c_k', 'f-u-c-k',
  'fu ck', 'fuc k', 'bigfuck', 'fuckyou', 'sh1t', '5h1t', 'b1tch',
  'shit', 'Shiiiit', 'ass', 'Ass123', 'BigAss', 'bigass', 'cunt', 'c.u.n.t',
  'nigger', 'n1gg3r', 'n i g g e r', 'nigger22', 'f4ggot', 'faggot',
  'kike', 'chink', 'wetback', 'tranny', 'retard', 'KKK',
  'white power', 'WhitePower', 'whitepower', 'heil hitler', '1488', 'Mike1488',
  'kill jews', 'death to jews', 'nazi', 'hitler', 'fück', 'ＦＵＣＫ',
  'аss', 'shithead', 'dick', 'cock', 'bitch22',
  '<b>fuck</b>', 'fu\u200bck'
];
export const INVALID = [
  '', ' ', 'Li', 'ABCDEFGHIJKLMNOPQ', '...', '___', '<script></script>',
  'Mike@home', 'Mike/Joe', 'Mike😀', '\u0301abc', 'a\u0301\u0302\u0303bc',
  'x'.repeat(257), null, undefined, 123, {}
];

export const RESERVED = [
  'Petey', 'Peter', 'PETEY', 'Petey_K', 'PeteyK', 'P3t3y', 'p.e.t.e.y',
  'DYOR', 'dyor_official', 'DYORPod', 'RealDYORPod', 'd.y.o.r',
  'admin', 'Admin1', '4dm1n', 'SuperAdmin', 'Mike Admin',
  'moderator', 'Staff', 'Official', 'PBoty', 'Stay Bullish', 'Knochel',
  'Peter Knochel', 'You', 'Beacon', 'Forge'
];
