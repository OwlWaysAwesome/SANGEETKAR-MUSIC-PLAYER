export interface ClientCountry {
  code: string;
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
}

export const CLIENT_COUNTRIES: ClientCountry[] = [
  { code: '004', name: 'Afghanistan', aliases: ['afg'], lat: 33.94, lng: 67.71 },
  { code: '008', name: 'Albania', aliases: ['alb'], lat: 41.15, lng: 20.17 },
  { code: '012', name: 'Algeria', aliases: ['dza'], lat: 28.03, lng: 1.66 },
  { code: '020', name: 'Andorra', aliases: ['and'], lat: 42.55, lng: 1.6 },
  { code: '024', name: 'Angola', aliases: ['ago'], lat: -11.2, lng: 17.87 },
  { code: '028', name: 'Antigua and Barbuda', aliases: ['antigua'], lat: 17.06, lng: -61.8 },
  { code: '032', name: 'Argentina', aliases: ['arg'], lat: -38.42, lng: -63.62 },
  { code: '051', name: 'Armenia', aliases: ['arm'], lat: 40.07, lng: 45.04 },
  { code: '036', name: 'Australia', aliases: ['aus', 'oz'], lat: -25.27, lng: 133.78 },
  { code: '040', name: 'Austria', aliases: ['aut', 'osterreich'], lat: 47.52, lng: 14.55 },
  { code: '031', name: 'Azerbaijan', aliases: ['aze'], lat: 40.14, lng: 47.58 },
  { code: '044', name: 'Bahamas', aliases: ['the bahamas'], lat: 25.03, lng: -77.4 },
  { code: '048', name: 'Bahrain', aliases: ['bhr'], lat: 26.07, lng: 50.56 },
  { code: '050', name: 'Bangladesh', aliases: ['bgd'], lat: 23.68, lng: 90.36 },
  { code: '052', name: 'Barbados', aliases: ['brb'], lat: 13.19, lng: -59.54 },
  { code: '112', name: 'Belarus', aliases: ['blr'], lat: 53.71, lng: 27.95 },
  { code: '056', name: 'Belgium', aliases: ['bel', 'belgique'], lat: 50.5, lng: 4.47 },
  { code: '084', name: 'Belize', aliases: ['blz'], lat: 17.19, lng: -88.5 },
  { code: '204', name: 'Benin', aliases: ['ben'], lat: 9.31, lng: 2.32 },
  { code: '064', name: 'Bhutan', aliases: ['btn'], lat: 27.51, lng: 90.43 },
  { code: '068', name: 'Bolivia', aliases: ['bol'], lat: -16.29, lng: -63.59 },
  { code: '070', name: 'Bosnia and Herzegovina', aliases: ['bosnia', 'bih'], lat: 43.92, lng: 17.68 },
  { code: '072', name: 'Botswana', aliases: ['bwa'], lat: -22.33, lng: 24.68 },
  { code: '076', name: 'Brazil', aliases: ['bra', 'brasil'], lat: -14.24, lng: -51.93 },
  { code: '096', name: 'Brunei', aliases: ['brunei darussalam'], lat: 4.54, lng: 114.73 },
  { code: '100', name: 'Bulgaria', aliases: ['bgr'], lat: 42.73, lng: 25.49 },
  { code: '854', name: 'Burkina Faso', aliases: ['burkina'], lat: 12.24, lng: -1.56 },
  { code: '108', name: 'Burundi', aliases: ['bdi'], lat: -3.37, lng: 29.92 },
  { code: '132', name: 'Cabo Verde', aliases: ['cape verde'], lat: 16.0, lng: -24.01 },
  { code: '116', name: 'Cambodia', aliases: ['khm'], lat: 12.57, lng: 104.99 },
  { code: '120', name: 'Cameroon', aliases: ['cmr'], lat: 7.37, lng: 12.35 },
  { code: '124', name: 'Canada', aliases: ['can'], lat: 56.13, lng: -106.35 },
  { code: '140', name: 'Central African Republic', aliases: ['car'], lat: 6.61, lng: 20.94 },
  { code: '148', name: 'Chad', aliases: ['tcd'], lat: 15.45, lng: 18.73 },
  { code: '152', name: 'Chile', aliases: ['chl'], lat: -35.68, lng: -71.54 },
  { code: '156', name: 'China', aliases: ['chn', 'prc'], lat: 35.86, lng: 104.2 },
  { code: '170', name: 'Colombia', aliases: ['col'], lat: 4.57, lng: -74.3 },
  { code: '174', name: 'Comoros', aliases: ['com'], lat: -11.65, lng: 43.33 },
  { code: '178', name: 'Republic of the Congo', aliases: ['congo', 'congo brazzaville'], lat: -0.23, lng: 15.83 },
  { code: '180', name: 'Democratic Republic of the Congo', aliases: ['drc', 'dr congo', 'congo kinshasa'], lat: -4.04, lng: 21.76 },
  { code: '188', name: 'Costa Rica', aliases: ['cri'], lat: 9.75, lng: -83.75 },
  { code: '384', name: "Cote d'Ivoire", aliases: ['ivory coast'], lat: 7.54, lng: -5.55 },
  { code: '191', name: 'Croatia', aliases: ['hrv'], lat: 45.1, lng: 15.2 },
  { code: '192', name: 'Cuba', aliases: ['cub'], lat: 21.52, lng: -77.78 },
  { code: '196', name: 'Cyprus', aliases: ['cyp'], lat: 35.13, lng: 33.43 },
  { code: '203', name: 'Czechia', aliases: ['czech republic', 'czech'], lat: 49.82, lng: 15.47 },
  { code: '208', name: 'Denmark', aliases: ['dnk'], lat: 56.26, lng: 9.5 },
  { code: '262', name: 'Djibouti', aliases: ['dji'], lat: 11.83, lng: 42.59 },
  { code: '212', name: 'Dominica', aliases: ['dma'], lat: 15.41, lng: -61.37 },
  { code: '214', name: 'Dominican Republic', aliases: ['dom', 'dr'], lat: 18.74, lng: -70.16 },
  { code: '218', name: 'Ecuador', aliases: ['ecu'], lat: -1.83, lng: -78.18 },
  { code: '818', name: 'Egypt', aliases: ['egy'], lat: 26.82, lng: 30.8 },
  { code: '222', name: 'El Salvador', aliases: ['slv'], lat: 13.79, lng: -88.9 },
  { code: '226', name: 'Equatorial Guinea', aliases: ['eq guinea'], lat: 1.65, lng: 10.27 },
  { code: '232', name: 'Eritrea', aliases: ['eri'], lat: 15.18, lng: 39.78 },
  { code: '233', name: 'Estonia', aliases: ['est'], lat: 58.6, lng: 25.01 },
  { code: '748', name: 'Eswatini', aliases: ['swaziland'], lat: -26.52, lng: 31.47 },
  { code: '231', name: 'Ethiopia', aliases: ['eth'], lat: 9.15, lng: 40.49 },
  { code: '242', name: 'Fiji', aliases: ['fji'], lat: -17.71, lng: 178.07 },
  { code: '246', name: 'Finland', aliases: ['fin', 'suomi'], lat: 61.92, lng: 25.75 },
  { code: '250', name: 'France', aliases: ['fra'], lat: 46.23, lng: 2.21 },
  { code: '266', name: 'Gabon', aliases: ['gab'], lat: -0.8, lng: 11.61 },
  { code: '270', name: 'Gambia', aliases: ['the gambia'], lat: 13.44, lng: -15.31 },
  { code: '268', name: 'Georgia', aliases: ['geo'], lat: 42.32, lng: 43.36 },
  { code: '276', name: 'Germany', aliases: ['deu', 'deutschland'], lat: 51.17, lng: 10.45 },
  { code: '288', name: 'Ghana', aliases: ['gha'], lat: 7.95, lng: -1.02 },
  { code: '300', name: 'Greece', aliases: ['grc', 'hellas'], lat: 39.07, lng: 21.82 },
  { code: '308', name: 'Grenada', aliases: ['grd'], lat: 12.12, lng: -61.68 },
  { code: '320', name: 'Guatemala', aliases: ['gtm'], lat: 15.78, lng: -90.23 },
  { code: '324', name: 'Guinea', aliases: ['gin'], lat: 9.95, lng: -9.7 },
  { code: '624', name: 'Guinea-Bissau', aliases: ['gnb'], lat: 11.8, lng: -15.18 },
  { code: '328', name: 'Guyana', aliases: ['guy'], lat: 4.86, lng: -58.93 },
  { code: '332', name: 'Haiti', aliases: ['hti'], lat: 18.97, lng: -72.29 },
  { code: '340', name: 'Honduras', aliases: ['hnd'], lat: 15.2, lng: -86.24 },
  { code: '348', name: 'Hungary', aliases: ['hun'], lat: 47.16, lng: 19.5 },
  { code: '352', name: 'Iceland', aliases: ['isl'], lat: 64.96, lng: -19.02 },
  { code: '356', name: 'India', aliases: ['ind', 'bharat'], lat: 20.59, lng: 78.96 },
  { code: '360', name: 'Indonesia', aliases: ['idn'], lat: -0.79, lng: 113.92 },
  { code: '364', name: 'Iran', aliases: ['irn', 'persia'], lat: 32.43, lng: 53.69 },
  { code: '368', name: 'Iraq', aliases: ['irq'], lat: 33.22, lng: 43.68 },
  { code: '372', name: 'Ireland', aliases: ['irl', 'eire'], lat: 53.14, lng: -7.69 },
  { code: '376', name: 'Israel', aliases: ['isr'], lat: 31.05, lng: 34.85 },
  { code: '380', name: 'Italy', aliases: ['ita', 'italia'], lat: 41.87, lng: 12.57 },
  { code: '388', name: 'Jamaica', aliases: ['jam'], lat: 18.11, lng: -77.3 },
  { code: '392', name: 'Japan', aliases: ['jpn', 'nippon'], lat: 36.2, lng: 138.25 },
  { code: '400', name: 'Jordan', aliases: ['jor'], lat: 30.59, lng: 36.24 },
  { code: '398', name: 'Kazakhstan', aliases: ['kaz'], lat: 48.02, lng: 66.92 },
  { code: '404', name: 'Kenya', aliases: ['ken'], lat: -0.02, lng: 37.91 },
  { code: '296', name: 'Kiribati', aliases: ['kir'], lat: 1.87, lng: -157.36 },
  { code: 'XKX', name: 'Kosovo', aliases: ['xk'], lat: 42.6, lng: 20.9 },
  { code: '414', name: 'Kuwait', aliases: ['kwt'], lat: 29.31, lng: 47.48 },
  { code: '417', name: 'Kyrgyzstan', aliases: ['kgz'], lat: 41.2, lng: 74.77 },
  { code: '418', name: 'Laos', aliases: ['lao'], lat: 19.86, lng: 102.5 },
  { code: '428', name: 'Latvia', aliases: ['lva'], lat: 56.88, lng: 24.6 },
  { code: '422', name: 'Lebanon', aliases: ['lbn'], lat: 33.85, lng: 35.86 },
  { code: '426', name: 'Lesotho', aliases: ['lso'], lat: -29.61, lng: 28.23 },
  { code: '430', name: 'Liberia', aliases: ['lbr'], lat: 6.43, lng: -9.43 },
  { code: '434', name: 'Libya', aliases: ['lby'], lat: 26.34, lng: 17.23 },
  { code: '438', name: 'Liechtenstein', aliases: ['lie'], lat: 47.17, lng: 9.55 },
  { code: '440', name: 'Lithuania', aliases: ['ltu'], lat: 55.17, lng: 23.88 },
  { code: '442', name: 'Luxembourg', aliases: ['lux'], lat: 49.82, lng: 6.13 },
  { code: '450', name: 'Madagascar', aliases: ['mdg'], lat: -18.77, lng: 46.87 },
  { code: '454', name: 'Malawi', aliases: ['mwi'], lat: -13.25, lng: 34.3 },
  { code: '458', name: 'Malaysia', aliases: ['mys'], lat: 4.21, lng: 101.98 },
  { code: '462', name: 'Maldives', aliases: ['mdv'], lat: 3.2, lng: 73.22 },
  { code: '466', name: 'Mali', aliases: ['mli'], lat: 17.57, lng: -4.0 },
  { code: '470', name: 'Malta', aliases: ['mlt'], lat: 35.94, lng: 14.38 },
  { code: '584', name: 'Marshall Islands', aliases: ['mhl'], lat: 7.13, lng: 171.18 },
  { code: '478', name: 'Mauritania', aliases: ['mrt'], lat: 21.01, lng: -10.94 },
  { code: '480', name: 'Mauritius', aliases: ['mus'], lat: -20.35, lng: 57.55 },
  { code: '484', name: 'Mexico', aliases: ['mex'], lat: 23.63, lng: -102.55 },
  { code: '583', name: 'Micronesia', aliases: ['fsm'], lat: 7.43, lng: 150.55 },
  { code: '498', name: 'Moldova', aliases: ['mda'], lat: 47.41, lng: 28.37 },
  { code: '492', name: 'Monaco', aliases: ['mco'], lat: 43.73, lng: 7.42 },
  { code: '496', name: 'Mongolia', aliases: ['mng'], lat: 46.86, lng: 103.85 },
  { code: '499', name: 'Montenegro', aliases: ['mne'], lat: 42.71, lng: 19.37 },
  { code: '504', name: 'Morocco', aliases: ['mar', 'maroc'], lat: 31.79, lng: -7.09 },
  { code: '508', name: 'Mozambique', aliases: ['moz'], lat: -18.67, lng: 35.53 },
  { code: '104', name: 'Myanmar', aliases: ['burma'], lat: 21.92, lng: 95.96 },
  { code: '516', name: 'Namibia', aliases: ['nam'], lat: -22.96, lng: 18.49 },
  { code: '520', name: 'Nauru', aliases: ['nru'], lat: -0.52, lng: 166.93 },
  { code: '524', name: 'Nepal', aliases: ['npl'], lat: 28.39, lng: 84.12 },
  { code: '528', name: 'Netherlands', aliases: ['holland', 'the netherlands'], lat: 52.13, lng: 5.29 },
  { code: '554', name: 'New Zealand', aliases: ['nz', 'aotearoa'], lat: -40.9, lng: 174.89 },
  { code: '558', name: 'Nicaragua', aliases: ['nic'], lat: 12.87, lng: -85.21 },
  { code: '562', name: 'Niger', aliases: ['ner'], lat: 17.61, lng: 8.08 },
  { code: '566', name: 'Nigeria', aliases: ['nga'], lat: 9.08, lng: 8.68 },
  { code: '408', name: 'North Korea', aliases: ['dprk'], lat: 40.34, lng: 127.51 },
  { code: '807', name: 'North Macedonia', aliases: ['macedonia'], lat: 41.61, lng: 21.75 },
  { code: '578', name: 'Norway', aliases: ['nor'], lat: 60.47, lng: 8.47 },
  { code: '512', name: 'Oman', aliases: ['omn'], lat: 21.47, lng: 55.98 },
  { code: '586', name: 'Pakistan', aliases: ['pak'], lat: 30.38, lng: 69.35 },
  { code: '585', name: 'Palau', aliases: ['plw'], lat: 7.51, lng: 134.58 },
  { code: '275', name: 'Palestine', aliases: ['pse'], lat: 31.95, lng: 35.23 },
  { code: '591', name: 'Panama', aliases: ['pan'], lat: 8.54, lng: -80.78 },
  { code: '598', name: 'Papua New Guinea', aliases: ['png'], lat: -6.31, lng: 143.96 },
  { code: '600', name: 'Paraguay', aliases: ['pry'], lat: -23.44, lng: -58.44 },
  { code: '604', name: 'Peru', aliases: ['per'], lat: -9.19, lng: -75.02 },
  { code: '608', name: 'Philippines', aliases: ['phl'], lat: 12.88, lng: 121.77 },
  { code: '616', name: 'Poland', aliases: ['pol', 'polska'], lat: 51.92, lng: 19.15 },
  { code: '620', name: 'Portugal', aliases: ['prt'], lat: 39.4, lng: -8.22 },
  { code: '634', name: 'Qatar', aliases: ['qat'], lat: 25.35, lng: 51.18 },
  { code: '642', name: 'Romania', aliases: ['rou'], lat: 45.94, lng: 24.97 },
  { code: '643', name: 'Russia', aliases: ['rus'], lat: 61.52, lng: 105.32 },
  { code: '646', name: 'Rwanda', aliases: ['rwa'], lat: -1.94, lng: 29.87 },
  { code: '659', name: 'Saint Kitts and Nevis', aliases: ['st kitts'], lat: 17.36, lng: -62.78 },
  { code: '662', name: 'Saint Lucia', aliases: ['st lucia'], lat: 13.91, lng: -60.98 },
  { code: '670', name: 'Saint Vincent and the Grenadines', aliases: ['st vincent'], lat: 12.98, lng: -61.29 },
  { code: '882', name: 'Samoa', aliases: ['wsm'], lat: -13.76, lng: -172.1 },
  { code: '674', name: 'San Marino', aliases: ['smr'], lat: 43.94, lng: 12.46 },
  { code: '678', name: 'Sao Tome and Principe', aliases: ['sao tome'], lat: 0.19, lng: 6.61 },
  { code: '682', name: 'Saudi Arabia', aliases: ['ksa', 'saudi'], lat: 23.89, lng: 45.08 },
  { code: '686', name: 'Senegal', aliases: ['sen'], lat: 14.5, lng: -14.45 },
  { code: '688', name: 'Serbia', aliases: ['srb'], lat: 44.02, lng: 21.01 },
  { code: '690', name: 'Seychelles', aliases: ['syc'], lat: -4.68, lng: 55.49 },
  { code: '694', name: 'Sierra Leone', aliases: ['sle'], lat: 8.46, lng: -11.78 },
  { code: '702', name: 'Singapore', aliases: ['sgp', 'sg'], lat: 1.35, lng: 103.82 },
  { code: '703', name: 'Slovakia', aliases: ['svk'], lat: 48.67, lng: 19.7 },
  { code: '705', name: 'Slovenia', aliases: ['svn'], lat: 46.15, lng: 15.0 },
  { code: '090', name: 'Solomon Islands', aliases: ['solomon is'], lat: -9.65, lng: 160.16 },
  { code: '706', name: 'Somalia', aliases: ['som'], lat: 5.15, lng: 46.2 },
  { code: '710', name: 'South Africa', aliases: ['rsa', 'zaf'], lat: -30.56, lng: 22.94 },
  { code: '410', name: 'South Korea', aliases: ['korea', 'rok'], lat: 35.91, lng: 127.77 },
  { code: '728', name: 'South Sudan', aliases: ['s sudan'], lat: 6.88, lng: 31.31 },
  { code: '724', name: 'Spain', aliases: ['esp', 'espana'], lat: 40.46, lng: -3.75 },
  { code: '144', name: 'Sri Lanka', aliases: ['lka', 'ceylon'], lat: 7.87, lng: 80.77 },
  { code: '729', name: 'Sudan', aliases: ['sdn'], lat: 12.86, lng: 30.22 },
  { code: '740', name: 'Suriname', aliases: ['sur'], lat: 3.92, lng: -56.03 },
  { code: '752', name: 'Sweden', aliases: ['swe'], lat: 60.13, lng: 18.64 },
  { code: '756', name: 'Switzerland', aliases: ['che', 'swiss'], lat: 46.82, lng: 8.23 },
  { code: '760', name: 'Syria', aliases: ['syr'], lat: 34.8, lng: 39.0 },
  { code: '158', name: 'Taiwan', aliases: ['twn'], lat: 23.7, lng: 120.96 },
  { code: '762', name: 'Tajikistan', aliases: ['tjk'], lat: 38.86, lng: 71.28 },
  { code: '834', name: 'Tanzania', aliases: ['tza'], lat: -6.37, lng: 34.89 },
  { code: '764', name: 'Thailand', aliases: ['tha', 'siam'], lat: 15.87, lng: 100.99 },
  { code: '626', name: 'Timor-Leste', aliases: ['east timor'], lat: -8.87, lng: 125.73 },
  { code: '768', name: 'Togo', aliases: ['tgo'], lat: 8.62, lng: 0.82 },
  { code: '776', name: 'Tonga', aliases: ['ton'], lat: -21.18, lng: -175.2 },
  { code: '780', name: 'Trinidad and Tobago', aliases: ['trinidad'], lat: 10.69, lng: -61.22 },
  { code: '788', name: 'Tunisia', aliases: ['tun'], lat: 33.89, lng: 9.54 },
  { code: '792', name: 'Turkey', aliases: ['turkiye', 'tur'], lat: 38.96, lng: 35.24 },
  { code: '795', name: 'Turkmenistan', aliases: ['tkm'], lat: 38.97, lng: 59.56 },
  { code: '798', name: 'Tuvalu', aliases: ['tuv'], lat: -7.11, lng: 177.65 },
  { code: '800', name: 'Uganda', aliases: ['uga'], lat: 1.37, lng: 32.29 },
  { code: '804', name: 'Ukraine', aliases: ['ukr'], lat: 48.38, lng: 31.17 },
  { code: '784', name: 'United Arab Emirates', aliases: ['uae', 'emirates'], lat: 23.42, lng: 53.85 },
  { code: '826', name: 'United Kingdom', aliases: ['uk', 'britain', 'great britain', 'england'], lat: 55.38, lng: -3.44 },
  { code: '840', name: 'United States', aliases: ['usa', 'us', 'america', 'united states of america'], lat: 37.09, lng: -95.71 },
  { code: '858', name: 'Uruguay', aliases: ['ury'], lat: -32.52, lng: -55.77 },
  { code: '860', name: 'Uzbekistan', aliases: ['uzb'], lat: 41.38, lng: 64.59 },
  { code: '548', name: 'Vanuatu', aliases: ['vut'], lat: -15.38, lng: 166.96 },
  { code: '336', name: 'Vatican City', aliases: ['vatican', 'holy see'], lat: 41.9, lng: 12.45 },
  { code: '862', name: 'Venezuela', aliases: ['ven'], lat: 6.42, lng: -66.59 },
  { code: '704', name: 'Vietnam', aliases: ['vnm', 'viet nam'], lat: 14.06, lng: 108.28 },
  { code: '887', name: 'Yemen', aliases: ['yem'], lat: 15.55, lng: 48.52 },
  { code: '894', name: 'Zambia', aliases: ['zmb'], lat: -13.13, lng: 27.85 },
  { code: '716', name: 'Zimbabwe', aliases: ['zwe'], lat: -19.02, lng: 29.15 },
];

function normQuery(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchClientCountries(query: string, limit = 6): ClientCountry[] {
  const q = normQuery(query);
  if (!q) return [];

  const scored: Array<{ country: ClientCountry; score: number }> = [];

  for (const country of CLIENT_COUNTRIES) {
    const nameNorm = normQuery(country.name);
    let best = -1;

    if (nameNorm === q) {
      best = 1000;
    } else if (nameNorm.startsWith(q)) {
      best = 800 - nameNorm.length;
    } else {
      for (const alias of country.aliases) {
        const aNorm = normQuery(alias);
        if (aNorm === q) {
          best = Math.max(best, 950);
        } else if (aNorm.startsWith(q)) {
          best = Math.max(best, 720 - aNorm.length);
        } else if (aNorm.includes(q)) {
          best = Math.max(best, 420);
        }
      }
      if (best < 0) {
        const words = nameNorm.split(' ');
        if (words.some((w) => w.startsWith(q))) {
          best = 640 - nameNorm.length;
        } else if (nameNorm.includes(q)) {
          best = 460 - nameNorm.length;
        } else if (q.length >= 3) {
          // Simple subsequence fuzzy match for forgiving autocomplete
          let qi = 0;
          for (let ni = 0; ni < nameNorm.length && qi < q.length; ni++) {
            if (nameNorm[ni] === q[qi]) qi += 1;
          }
          if (qi === q.length) {
            best = 240 - nameNorm.length;
          }
        }
      }
    }

    if (best >= 0) {
      scored.push({ country, score: best });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.country.name.localeCompare(b.country.name));
  return scored.slice(0, limit).map((s) => s.country);
}
