import { feature, neighbors } from 'topojson-client';
import type { GlobleThermalTier } from '../models';
import { normalizeText, levenshteinDistance } from './textNormalize';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const worldAtlas = require('world-atlas/countries-110m.json');

export interface CountryEntry {
  /** ISO 3166-1 numeric string matching world-atlas/countries-110m.json, or 'XKX' for Kosovo */
  code: string;
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
  /** Land-bordering sovereign country codes (symmetry is enforced automatically on init) */
  borders: string[];
}

export const GLOBLE_THERMAL_COLORS: Record<GlobleThermalTier, string> = {
  cold: '#39485A',
  medium: '#9E7B4F',
  warm: '#D9823B',
  hot: '#E05245',
  correct: '#34D399',
};

/**
 * All 197 sovereign countries (193 UN members + Vatican City, Palestine, Taiwan, Kosovo)
 * with canonical display names, common aliases, centroids, and verified land-border adjacency.
 */
export const SOVEREIGN_COUNTRIES: CountryEntry[] = [
  { code: '004', name: 'Afghanistan', aliases: ['afg'], lat: 33.94, lng: 67.71, borders: ['156', '364', '586', '762', '795', '860'] },
  { code: '008', name: 'Albania', aliases: ['alb', 'shqiperia'], lat: 41.15, lng: 20.17, borders: ['300', '499', '807', 'XKX'] },
  { code: '012', name: 'Algeria', aliases: ['dza', 'algerie'], lat: 28.03, lng: 1.66, borders: ['434', '466', '478', '504', '562', '788'] },
  { code: '020', name: 'Andorra', aliases: ['and'], lat: 42.55, lng: 1.6, borders: ['250', '724'] },
  { code: '024', name: 'Angola', aliases: ['ago'], lat: -11.2, lng: 17.87, borders: ['178', '180', '516', '894'] },
  { code: '028', name: 'Antigua and Barbuda', aliases: ['antigua', 'atg'], lat: 17.06, lng: -61.8, borders: [] },
  { code: '032', name: 'Argentina', aliases: ['arg'], lat: -38.42, lng: -63.62, borders: ['068', '076', '152', '600', '858'] },
  { code: '051', name: 'Armenia', aliases: ['arm'], lat: 40.07, lng: 45.04, borders: ['031', '268', '364', '792'] },
  { code: '036', name: 'Australia', aliases: ['aus', 'oz'], lat: -25.27, lng: 133.78, borders: [] },
  { code: '040', name: 'Austria', aliases: ['aut', 'osterreich'], lat: 47.52, lng: 14.55, borders: ['203', '276', '348', '380', '438', '703', '705', '756'] },
  { code: '031', name: 'Azerbaijan', aliases: ['aze'], lat: 40.14, lng: 47.58, borders: ['051', '268', '364', '643', '792'] },
  { code: '044', name: 'Bahamas', aliases: ['the bahamas', 'bhs'], lat: 25.03, lng: -77.4, borders: [] },
  { code: '048', name: 'Bahrain', aliases: ['bhr'], lat: 26.07, lng: 50.56, borders: [] },
  { code: '050', name: 'Bangladesh', aliases: ['bgd'], lat: 23.68, lng: 90.36, borders: ['104', '356'] },
  { code: '052', name: 'Barbados', aliases: ['brb'], lat: 13.19, lng: -59.54, borders: [] },
  { code: '112', name: 'Belarus', aliases: ['blr', 'belorussia'], lat: 53.71, lng: 27.95, borders: ['428', '440', '616', '643', '804'] },
  { code: '056', name: 'Belgium', aliases: ['bel', 'belgique', 'belgie'], lat: 50.5, lng: 4.47, borders: ['250', '276', '442', '528'] },
  { code: '084', name: 'Belize', aliases: ['blz'], lat: 17.19, lng: -88.5, borders: ['320', '484'] },
  { code: '204', name: 'Benin', aliases: ['ben'], lat: 9.31, lng: 2.32, borders: ['562', '566', '768', '854'] },
  { code: '064', name: 'Bhutan', aliases: ['btn'], lat: 27.51, lng: 90.43, borders: ['156', '356'] },
  { code: '068', name: 'Bolivia', aliases: ['bol'], lat: -16.29, lng: -63.59, borders: ['032', '076', '152', '600', '604'] },
  { code: '070', name: 'Bosnia and Herzegovina', aliases: ['bosnia', 'bih', 'bosnia and herz', 'bosnia herzegovina'], lat: 43.92, lng: 17.68, borders: ['191', '499', '688'] },
  { code: '072', name: 'Botswana', aliases: ['bwa'], lat: -22.33, lng: 24.68, borders: ['516', '710', '716', '894'] },
  { code: '076', name: 'Brazil', aliases: ['bra', 'brasil'], lat: -14.24, lng: -51.93, borders: ['032', '068', '170', '250', '328', '600', '604', '740', '858', '862'] },
  { code: '096', name: 'Brunei', aliases: ['brunei darussalam', 'brn'], lat: 4.54, lng: 114.73, borders: ['458'] },
  { code: '100', name: 'Bulgaria', aliases: ['bgr'], lat: 42.73, lng: 25.49, borders: ['300', '642', '688', '792', '807'] },
  { code: '854', name: 'Burkina Faso', aliases: ['bfa', 'burkina'], lat: 12.24, lng: -1.56, borders: ['204', '288', '384', '466', '562', '768'] },
  { code: '108', name: 'Burundi', aliases: ['bdi'], lat: -3.37, lng: 29.92, borders: ['180', '646', '834'] },
  { code: '132', name: 'Cabo Verde', aliases: ['cape verde', 'cpv'], lat: 16.0, lng: -24.01, borders: [] },
  { code: '116', name: 'Cambodia', aliases: ['khm', 'kampuchea'], lat: 12.57, lng: 104.99, borders: ['418', '704', '764'] },
  { code: '120', name: 'Cameroon', aliases: ['cmr', 'cameroun'], lat: 7.37, lng: 12.35, borders: ['140', '148', '178', '226', '266', '566'] },
  { code: '124', name: 'Canada', aliases: ['can'], lat: 56.13, lng: -106.35, borders: ['840'] },
  { code: '140', name: 'Central African Republic', aliases: ['car', 'caf', 'central african rep'], lat: 6.61, lng: 20.94, borders: ['120', '148', '178', '180', '728', '729'] },
  { code: '148', name: 'Chad', aliases: ['tcd', 'tchad'], lat: 15.45, lng: 18.73, borders: ['120', '140', '434', '562', '566', '729'] },
  { code: '152', name: 'Chile', aliases: ['chl'], lat: -35.68, lng: -71.54, borders: ['032', '068', '604'] },
  { code: '156', name: 'China', aliases: ['chn', 'prc', 'peoples republic of china'], lat: 35.86, lng: 104.2, borders: ['004', '064', '104', '356', '398', '408', '417', '418', '496', '524', '586', '643', '704', '762'] },
  { code: '170', name: 'Colombia', aliases: ['col'], lat: 4.57, lng: -74.3, borders: ['076', '218', '591', '604', '862'] },
  { code: '174', name: 'Comoros', aliases: ['com'], lat: -11.65, lng: 43.33, borders: [] },
  { code: '178', name: 'Republic of the Congo', aliases: ['congo', 'congo brazzaville', 'roc', 'cog', 'republic of congo'], lat: -0.23, lng: 15.83, borders: ['024', '120', '140', '180', '266'] },
  { code: '180', name: 'Democratic Republic of the Congo', aliases: ['drc', 'dr congo', 'dem rep congo', 'congo kinshasa', 'cod', 'zaire'], lat: -4.04, lng: 21.76, borders: ['024', '108', '140', '178', '646', '728', '800', '834', '894'] },
  { code: '188', name: 'Costa Rica', aliases: ['cri'], lat: 9.75, lng: -83.75, borders: ['558', '591'] },
  { code: '384', name: "Cote d'Ivoire", aliases: ['ivory coast', 'civ', 'cote divoire'], lat: 7.54, lng: -5.55, borders: ['288', '324', '430', '466', '854'] },
  { code: '191', name: 'Croatia', aliases: ['hrv', 'hrvatska'], lat: 45.1, lng: 15.2, borders: ['070', '348', '499', '688', '705'] },
  { code: '192', name: 'Cuba', aliases: ['cub'], lat: 21.52, lng: -77.78, borders: [] },
  { code: '196', name: 'Cyprus', aliases: ['cyp'], lat: 35.13, lng: 33.43, borders: [] },
  { code: '203', name: 'Czechia', aliases: ['czech republic', 'cze', 'czech'], lat: 49.82, lng: 15.47, borders: ['040', '276', '616', '703'] },
  { code: '208', name: 'Denmark', aliases: ['dnk', 'danmark'], lat: 56.26, lng: 9.5, borders: ['276'] },
  { code: '262', name: 'Djibouti', aliases: ['dji'], lat: 11.83, lng: 42.59, borders: ['231', '232', '706'] },
  { code: '212', name: 'Dominica', aliases: ['dma'], lat: 15.41, lng: -61.37, borders: [] },
  { code: '214', name: 'Dominican Republic', aliases: ['dom', 'dominican rep', 'dr'], lat: 18.74, lng: -70.16, borders: ['332'] },
  { code: '218', name: 'Ecuador', aliases: ['ecu'], lat: -1.83, lng: -78.18, borders: ['170', '604'] },
  { code: '818', name: 'Egypt', aliases: ['egy', 'misr'], lat: 26.82, lng: 30.8, borders: ['275', '376', '434', '729'] },
  { code: '222', name: 'El Salvador', aliases: ['slv', 'salvador'], lat: 13.79, lng: -88.9, borders: ['320', '340'] },
  { code: '226', name: 'Equatorial Guinea', aliases: ['eq guinea', 'gnq'], lat: 1.65, lng: 10.27, borders: ['120', '266'] },
  { code: '232', name: 'Eritrea', aliases: ['eri'], lat: 15.18, lng: 39.78, borders: ['231', '262', '729'] },
  { code: '233', name: 'Estonia', aliases: ['est', 'eesti'], lat: 58.6, lng: 25.01, borders: ['428', '643'] },
  { code: '748', name: 'Eswatini', aliases: ['swaziland', 'swz'], lat: -26.52, lng: 31.47, borders: ['508', '710'] },
  { code: '231', name: 'Ethiopia', aliases: ['eth'], lat: 9.15, lng: 40.49, borders: ['232', '262', '404', '706', '728', '729'] },
  { code: '242', name: 'Fiji', aliases: ['fji'], lat: -17.71, lng: 178.07, borders: [] },
  { code: '246', name: 'Finland', aliases: ['fin', 'suomi'], lat: 61.92, lng: 25.75, borders: ['578', '643', '752'] },
  { code: '250', name: 'France', aliases: ['fra'], lat: 46.23, lng: 2.21, borders: ['020', '056', '076', '276', '380', '442', '492', '724', '740', '756'] },
  { code: '266', name: 'Gabon', aliases: ['gab'], lat: -0.8, lng: 11.61, borders: ['120', '178', '226'] },
  { code: '270', name: 'Gambia', aliases: ['the gambia', 'gmb'], lat: 13.44, lng: -15.31, borders: ['686'] },
  { code: '268', name: 'Georgia', aliases: ['geo', 'sakartvelo'], lat: 42.32, lng: 43.36, borders: ['031', '051', '643', '792'] },
  { code: '276', name: 'Germany', aliases: ['deu', 'deutschland'], lat: 51.17, lng: 10.45, borders: ['040', '056', '203', '208', '250', '442', '528', '616', '756'] },
  { code: '288', name: 'Ghana', aliases: ['gha'], lat: 7.95, lng: -1.02, borders: ['384', '768', '854'] },
  { code: '300', name: 'Greece', aliases: ['grc', 'hellas', 'ellada'], lat: 39.07, lng: 21.82, borders: ['008', '100', '792', '807'] },
  { code: '308', name: 'Grenada', aliases: ['grd'], lat: 12.12, lng: -61.68, borders: [] },
  { code: '320', name: 'Guatemala', aliases: ['gtm'], lat: 15.78, lng: -90.23, borders: ['084', '222', '340', '484'] },
  { code: '324', name: 'Guinea', aliases: ['gin', 'guinea conakry'], lat: 9.95, lng: -9.7, borders: ['384', '430', '466', '624', '686', '694'] },
  { code: '624', name: 'Guinea-Bissau', aliases: ['gnb', 'guinea bissau'], lat: 11.8, lng: -15.18, borders: ['324', '686'] },
  { code: '328', name: 'Guyana', aliases: ['guy'], lat: 4.86, lng: -58.93, borders: ['076', '740', '862'] },
  { code: '332', name: 'Haiti', aliases: ['hti'], lat: 18.97, lng: -72.29, borders: ['214'] },
  { code: '340', name: 'Honduras', aliases: ['hnd'], lat: 15.2, lng: -86.24, borders: ['222', '320', '558'] },
  { code: '348', name: 'Hungary', aliases: ['hun', 'magyarorszag'], lat: 47.16, lng: 19.5, borders: ['040', '191', '642', '688', '703', '705', '804'] },
  { code: '352', name: 'Iceland', aliases: ['isl', 'island'], lat: 64.96, lng: -19.02, borders: [] },
  { code: '356', name: 'India', aliases: ['ind', 'bharat', 'hindustan'], lat: 20.59, lng: 78.96, borders: ['050', '064', '104', '156', '524', '586'] },
  { code: '360', name: 'Indonesia', aliases: ['idn'], lat: -0.79, lng: 113.92, borders: ['458', '598', '626'] },
  { code: '364', name: 'Iran', aliases: ['irn', 'persia'], lat: 32.43, lng: 53.69, borders: ['004', '031', '051', '368', '586', '792', '795'] },
  { code: '368', name: 'Iraq', aliases: ['irq'], lat: 33.22, lng: 43.68, borders: ['364', '400', '414', '682', '760', '792'] },
  { code: '372', name: 'Ireland', aliases: ['irl', 'eire', 'republic of ireland'], lat: 53.14, lng: -7.69, borders: ['826'] },
  { code: '376', name: 'Israel', aliases: ['isr'], lat: 31.05, lng: 34.85, borders: ['275', '400', '422', '760', '818'] },
  { code: '380', name: 'Italy', aliases: ['ita', 'italia'], lat: 41.87, lng: 12.57, borders: ['040', '250', '336', '674', '705', '756'] },
  { code: '388', name: 'Jamaica', aliases: ['jam'], lat: 18.11, lng: -77.3, borders: [] },
  { code: '392', name: 'Japan', aliases: ['jpn', 'nippon', 'nihon'], lat: 36.2, lng: 138.25, borders: [] },
  { code: '400', name: 'Jordan', aliases: ['jor'], lat: 30.59, lng: 36.24, borders: ['275', '368', '376', '682', '760'] },
  { code: '398', name: 'Kazakhstan', aliases: ['kaz'], lat: 48.02, lng: 66.92, borders: ['156', '417', '643', '795', '860'] },
  { code: '404', name: 'Kenya', aliases: ['ken'], lat: -0.02, lng: 37.91, borders: ['231', '706', '728', '800', '834'] },
  { code: '296', name: 'Kiribati', aliases: ['kir'], lat: 1.87, lng: -157.36, borders: [] },
  { code: 'XKX', name: 'Kosovo', aliases: ['xk', 'xkx'], lat: 42.6, lng: 20.9, borders: ['008', '499', '688', '807'] },
  { code: '414', name: 'Kuwait', aliases: ['kwt'], lat: 29.31, lng: 47.48, borders: ['368', '682'] },
  { code: '417', name: 'Kyrgyzstan', aliases: ['kgz', 'kyrgyz republic'], lat: 41.2, lng: 74.77, borders: ['156', '398', '762', '860'] },
  { code: '418', name: 'Laos', aliases: ['lao', 'lao pdr'], lat: 19.86, lng: 102.5, borders: ['104', '116', '156', '704', '764'] },
  { code: '428', name: 'Latvia', aliases: ['lva', 'latvija'], lat: 56.88, lng: 24.6, borders: ['112', '233', '440', '643'] },
  { code: '422', name: 'Lebanon', aliases: ['lbn'], lat: 33.85, lng: 35.86, borders: ['376', '760'] },
  { code: '426', name: 'Lesotho', aliases: ['lso'], lat: -29.61, lng: 28.23, borders: ['710'] },
  { code: '430', name: 'Liberia', aliases: ['lbr'], lat: 6.43, lng: -9.43, borders: ['324', '384', '694'] },
  { code: '434', name: 'Libya', aliases: ['lby'], lat: 26.34, lng: 17.23, borders: ['012', '148', '562', '729', '788', '818'] },
  { code: '438', name: 'Liechtenstein', aliases: ['lie'], lat: 47.17, lng: 9.55, borders: ['040', '756'] },
  { code: '440', name: 'Lithuania', aliases: ['ltu', 'lietuva'], lat: 55.17, lng: 23.88, borders: ['112', '428', '616', '643'] },
  { code: '442', name: 'Luxembourg', aliases: ['lux'], lat: 49.82, lng: 6.13, borders: ['056', '250', '276'] },
  { code: '450', name: 'Madagascar', aliases: ['mdg'], lat: -18.77, lng: 46.87, borders: [] },
  { code: '454', name: 'Malawi', aliases: ['mwi'], lat: -13.25, lng: 34.3, borders: ['508', '834', '894'] },
  { code: '458', name: 'Malaysia', aliases: ['mys'], lat: 4.21, lng: 101.98, borders: ['096', '360', '764'] },
  { code: '462', name: 'Maldives', aliases: ['mdv'], lat: 3.2, lng: 73.22, borders: [] },
  { code: '466', name: 'Mali', aliases: ['mli'], lat: 17.57, lng: -4.0, borders: ['012', '324', '384', '478', '562', '686', '854'] },
  { code: '470', name: 'Malta', aliases: ['mlt'], lat: 35.94, lng: 14.38, borders: [] },
  { code: '584', name: 'Marshall Islands', aliases: ['mhl'], lat: 7.13, lng: 171.18, borders: [] },
  { code: '478', name: 'Mauritania', aliases: ['mrt'], lat: 21.01, lng: -10.94, borders: ['012', '466', '504', '686'] },
  { code: '480', name: 'Mauritius', aliases: ['mus'], lat: -20.35, lng: 57.55, borders: [] },
  { code: '484', name: 'Mexico', aliases: ['mex'], lat: 23.63, lng: -102.55, borders: ['084', '320', '840'] },
  { code: '583', name: 'Micronesia', aliases: ['fsm', 'federated states of micronesia'], lat: 7.43, lng: 150.55, borders: [] },
  { code: '498', name: 'Moldova', aliases: ['mda'], lat: 47.41, lng: 28.37, borders: ['642', '804'] },
  { code: '492', name: 'Monaco', aliases: ['mco'], lat: 43.73, lng: 7.42, borders: ['250'] },
  { code: '496', name: 'Mongolia', aliases: ['mng'], lat: 46.86, lng: 103.85, borders: ['156', '643'] },
  { code: '499', name: 'Montenegro', aliases: ['mne'], lat: 42.71, lng: 19.37, borders: ['008', '070', '191', '688', 'XKX'] },
  { code: '504', name: 'Morocco', aliases: ['mar', 'maroc'], lat: 31.79, lng: -7.09, borders: ['012', '478', '724'] },
  { code: '508', name: 'Mozambique', aliases: ['moz'], lat: -18.67, lng: 35.53, borders: ['454', '710', '716', '748', '834', '894'] },
  { code: '104', name: 'Myanmar', aliases: ['burma', 'mmr'], lat: 21.92, lng: 95.96, borders: ['050', '156', '356', '418', '764'] },
  { code: '516', name: 'Namibia', aliases: ['nam'], lat: -22.96, lng: 18.49, borders: ['024', '072', '710', '894'] },
  { code: '520', name: 'Nauru', aliases: ['nru'], lat: -0.52, lng: 166.93, borders: [] },
  { code: '524', name: 'Nepal', aliases: ['npl'], lat: 28.39, lng: 84.12, borders: ['156', '356'] },
  { code: '528', name: 'Netherlands', aliases: ['holland', 'nld', 'the netherlands', 'dutch'], lat: 52.13, lng: 5.29, borders: ['056', '276'] },
  { code: '554', name: 'New Zealand', aliases: ['nz', 'nzl', 'aotearoa'], lat: -40.9, lng: 174.89, borders: [] },
  { code: '558', name: 'Nicaragua', aliases: ['nic'], lat: 12.87, lng: -85.21, borders: ['188', '340'] },
  { code: '562', name: 'Niger', aliases: ['ner'], lat: 17.61, lng: 8.08, borders: ['012', '148', '204', '434', '466', '566', '854'] },
  { code: '566', name: 'Nigeria', aliases: ['nga'], lat: 9.08, lng: 8.68, borders: ['120', '148', '204', '562'] },
  { code: '408', name: 'North Korea', aliases: ['dprk', 'prk', 'democratic peoples republic of korea'], lat: 40.34, lng: 127.51, borders: ['156', '410', '643'] },
  { code: '807', name: 'North Macedonia', aliases: ['macedonia', 'mkd', 'fyrom'], lat: 41.61, lng: 21.75, borders: ['008', '100', '300', '688', 'XKX'] },
  { code: '578', name: 'Norway', aliases: ['nor', 'norge'], lat: 60.47, lng: 8.47, borders: ['246', '643', '752'] },
  { code: '512', name: 'Oman', aliases: ['omn'], lat: 21.47, lng: 55.98, borders: ['682', '784', '887'] },
  { code: '586', name: 'Pakistan', aliases: ['pak'], lat: 30.38, lng: 69.35, borders: ['004', '156', '356', '364'] },
  { code: '585', name: 'Palau', aliases: ['plw'], lat: 7.51, lng: 134.58, borders: [] },
  { code: '275', name: 'Palestine', aliases: ['pse', 'palestinian territories', 'state of palestine'], lat: 31.95, lng: 35.23, borders: ['376', '400', '818'] },
  { code: '591', name: 'Panama', aliases: ['pan'], lat: 8.54, lng: -80.78, borders: ['170', '188'] },
  { code: '598', name: 'Papua New Guinea', aliases: ['png'], lat: -6.31, lng: 143.96, borders: ['360'] },
  { code: '600', name: 'Paraguay', aliases: ['pry'], lat: -23.44, lng: -58.44, borders: ['032', '068', '076'] },
  { code: '604', name: 'Peru', aliases: ['per'], lat: -9.19, lng: -75.02, borders: ['068', '076', '152', '170', '218'] },
  { code: '608', name: 'Philippines', aliases: ['phl', 'philippine islands'], lat: 12.88, lng: 121.77, borders: [] },
  { code: '616', name: 'Poland', aliases: ['pol', 'polska'], lat: 51.92, lng: 19.15, borders: ['112', '203', '276', '440', '643', '703', '804'] },
  { code: '620', name: 'Portugal', aliases: ['prt'], lat: 39.4, lng: -8.22, borders: ['724'] },
  { code: '634', name: 'Qatar', aliases: ['qat'], lat: 25.35, lng: 51.18, borders: ['682'] },
  { code: '642', name: 'Romania', aliases: ['rou'], lat: 45.94, lng: 24.97, borders: ['100', '348', '498', '688', '804'] },
  { code: '643', name: 'Russia', aliases: ['rus', 'russian federation'], lat: 61.52, lng: 105.32, borders: ['031', '112', '156', '233', '246', '268', '398', '408', '428', '440', '496', '578', '616', '804'] },
  { code: '646', name: 'Rwanda', aliases: ['rwa'], lat: -1.94, lng: 29.87, borders: ['108', '180', '800', '834'] },
  { code: '659', name: 'Saint Kitts and Nevis', aliases: ['st kitts and nevis', 'st kitts', 'kna'], lat: 17.36, lng: -62.78, borders: [] },
  { code: '662', name: 'Saint Lucia', aliases: ['st lucia', 'lca'], lat: 13.91, lng: -60.98, borders: [] },
  { code: '670', name: 'Saint Vincent and the Grenadines', aliases: ['st vincent', 'vct', 'saint vincent'], lat: 12.98, lng: -61.29, borders: [] },
  { code: '882', name: 'Samoa', aliases: ['wsm'], lat: -13.76, lng: -172.1, borders: [] },
  { code: '674', name: 'San Marino', aliases: ['smr'], lat: 43.94, lng: 12.46, borders: ['380'] },
  { code: '678', name: 'Sao Tome and Principe', aliases: ['stp', 'sao tome'], lat: 0.19, lng: 6.61, borders: [] },
  { code: '682', name: 'Saudi Arabia', aliases: ['ksa', 'sau', 'saudi'], lat: 23.89, lng: 45.08, borders: ['368', '400', '414', '512', '634', '784', '887'] },
  { code: '686', name: 'Senegal', aliases: ['sen'], lat: 14.5, lng: -14.45, borders: ['270', '324', '466', '478', '624'] },
  { code: '688', name: 'Serbia', aliases: ['srb', 'srbija'], lat: 44.02, lng: 21.01, borders: ['070', '100', '191', '348', '499', '642', '807', 'XKX'] },
  { code: '690', name: 'Seychelles', aliases: ['syc'], lat: -4.68, lng: 55.49, borders: [] },
  { code: '694', name: 'Sierra Leone', aliases: ['sle'], lat: 8.46, lng: -11.78, borders: ['324', '430'] },
  { code: '702', name: 'Singapore', aliases: ['sgp', 'sg'], lat: 1.35, lng: 103.82, borders: [] },
  { code: '703', name: 'Slovakia', aliases: ['svk', 'slovak republic'], lat: 48.67, lng: 19.7, borders: ['040', '203', '348', '616', '804'] },
  { code: '705', name: 'Slovenia', aliases: ['svn', 'slovenija'], lat: 46.15, lng: 15.0, borders: ['040', '191', '348', '380'] },
  { code: '090', name: 'Solomon Islands', aliases: ['solomon is', 'slb'], lat: -9.65, lng: 160.16, borders: [] },
  { code: '706', name: 'Somalia', aliases: ['som'], lat: 5.15, lng: 46.2, borders: ['231', '262', '404'] },
  { code: '710', name: 'South Africa', aliases: ['rsa', 'zaf'], lat: -30.56, lng: 22.94, borders: ['072', '426', '508', '516', '716', '748'] },
  { code: '410', name: 'South Korea', aliases: ['korea', 'rok', 'kor', 'republic of korea'], lat: 35.91, lng: 127.77, borders: ['408'] },
  { code: '728', name: 'South Sudan', aliases: ['s sudan', 'ssd'], lat: 6.88, lng: 31.31, borders: ['140', '180', '231', '404', '729', '800'] },
  { code: '724', name: 'Spain', aliases: ['esp', 'espana'], lat: 40.46, lng: -3.75, borders: ['020', '250', '504', '620'] },
  { code: '144', name: 'Sri Lanka', aliases: ['lka', 'ceylon'], lat: 7.87, lng: 80.77, borders: [] },
  { code: '729', name: 'Sudan', aliases: ['sdn'], lat: 12.86, lng: 30.22, borders: ['140', '148', '231', '232', '434', '728', '818'] },
  { code: '740', name: 'Suriname', aliases: ['sur'], lat: 3.92, lng: -56.03, borders: ['076', '250', '328'] },
  { code: '752', name: 'Sweden', aliases: ['swe', 'sverige'], lat: 60.13, lng: 18.64, borders: ['246', '578'] },
  { code: '756', name: 'Switzerland', aliases: ['che', 'swiss', 'schweiz', 'suisse'], lat: 46.82, lng: 8.23, borders: ['040', '250', '276', '380', '438'] },
  { code: '760', name: 'Syria', aliases: ['syr', 'syrian arab republic'], lat: 34.8, lng: 39.0, borders: ['368', '376', '400', '422', '792'] },
  { code: '158', name: 'Taiwan', aliases: ['twn', 'chinese taipei', 'roc taiwan'], lat: 23.7, lng: 120.96, borders: [] },
  { code: '762', name: 'Tajikistan', aliases: ['tjk'], lat: 38.86, lng: 71.28, borders: ['004', '156', '417', '860'] },
  { code: '834', name: 'Tanzania', aliases: ['tza'], lat: -6.37, lng: 34.89, borders: ['108', '180', '404', '454', '508', '646', '800', '894'] },
  { code: '764', name: 'Thailand', aliases: ['tha', 'siam'], lat: 15.87, lng: 100.99, borders: ['104', '116', '418', '458'] },
  { code: '626', name: 'Timor-Leste', aliases: ['east timor', 'tls', 'timor leste'], lat: -8.87, lng: 125.73, borders: ['360'] },
  { code: '768', name: 'Togo', aliases: ['tgo'], lat: 8.62, lng: 0.82, borders: ['204', '288', '854'] },
  { code: '776', name: 'Tonga', aliases: ['ton'], lat: -21.18, lng: -175.2, borders: [] },
  { code: '780', name: 'Trinidad and Tobago', aliases: ['trinidad', 'tto'], lat: 10.69, lng: -61.22, borders: [] },
  { code: '788', name: 'Tunisia', aliases: ['tun'], lat: 33.89, lng: 9.54, borders: ['012', '434'] },
  { code: '792', name: 'Turkey', aliases: ['turkiye', 'tur'], lat: 38.96, lng: 35.24, borders: ['031', '051', '100', '268', '300', '364', '368', '760'] },
  { code: '795', name: 'Turkmenistan', aliases: ['tkm'], lat: 38.97, lng: 59.56, borders: ['004', '364', '398', '860'] },
  { code: '798', name: 'Tuvalu', aliases: ['tuv'], lat: -7.11, lng: 177.65, borders: [] },
  { code: '800', name: 'Uganda', aliases: ['uga'], lat: 1.37, lng: 32.29, borders: ['180', '404', '646', '728', '834'] },
  { code: '804', name: 'Ukraine', aliases: ['ukr'], lat: 48.38, lng: 31.17, borders: ['112', '348', '498', '616', '642', '643', '703'] },
  { code: '784', name: 'United Arab Emirates', aliases: ['uae', 'are', 'emirates'], lat: 23.42, lng: 53.85, borders: ['512', '682'] },
  { code: '826', name: 'United Kingdom', aliases: ['uk', 'britain', 'great britain', 'england', 'gbr'], lat: 55.38, lng: -3.44, borders: ['372'] },
  { code: '840', name: 'United States', aliases: ['usa', 'us', 'united states of america', 'america', 'u s a', 'u s'], lat: 37.09, lng: -95.71, borders: ['124', '484'] },
  { code: '858', name: 'Uruguay', aliases: ['ury'], lat: -32.52, lng: -55.77, borders: ['032', '076'] },
  { code: '860', name: 'Uzbekistan', aliases: ['uzb'], lat: 41.38, lng: 64.59, borders: ['004', '398', '417', '762', '795'] },
  { code: '548', name: 'Vanuatu', aliases: ['vut'], lat: -15.38, lng: 166.96, borders: [] },
  { code: '336', name: 'Vatican City', aliases: ['vatican', 'holy see', 'vat'], lat: 41.9, lng: 12.45, borders: ['380'] },
  { code: '862', name: 'Venezuela', aliases: ['ven'], lat: 6.42, lng: -66.59, borders: ['076', '170', '328'] },
  { code: '704', name: 'Vietnam', aliases: ['vnm', 'viet nam'], lat: 14.06, lng: 108.28, borders: ['116', '156', '418'] },
  { code: '887', name: 'Yemen', aliases: ['yem'], lat: 15.55, lng: 48.52, borders: ['512', '682'] },
  { code: '894', name: 'Zambia', aliases: ['zmb'], lat: -13.13, lng: 27.85, borders: ['024', '072', '180', '454', '508', '516', '834', '716'] },
  { code: '716', name: 'Zimbabwe', aliases: ['zwe'], lat: -19.02, lng: 29.15, borders: ['072', '508', '710', '894'] },
];

const EARTH_RADIUS_KM = 6371.0088;
const DEG_TO_RAD = Math.PI / 180;

// Maps for O(1) lookup
const countryByCode = new Map<string, CountryEntry>();
const countryByNormName = new Map<string, CountryEntry>();
const adjacencyMap = new Map<string, Set<string>>();
/** Packed [latRad, lngRad, ...] outer ring vertices per country code for true border-to-border distance */
const countryVerticesRad = new Map<string, Float64Array>();
const distanceCache = new Map<string, { distanceKm: number; isAdjacent: boolean }>();

function extractFeatureCode(geom: any): string | null {
  if (geom?.id !== undefined && geom?.id !== null) {
    return String(geom.id).padStart(3, '0');
  }
  if (geom?.properties?.name === 'Kosovo') {
    return 'XKX';
  }
  return null;
}

function initCountriesGeometry() {
  // 1. Register sovereign countries & symmetric border lists
  for (const c of SOVEREIGN_COUNTRIES) {
    countryByCode.set(c.code, c);
    countryByNormName.set(normalizeText(c.name), c);
    for (const alias of c.aliases) {
      const norm = normalizeText(alias);
      if (norm && !countryByNormName.has(norm)) {
        countryByNormName.set(norm, c);
      }
    }
    if (!adjacencyMap.has(c.code)) adjacencyMap.set(c.code, new Set());
  }

  for (const c of SOVEREIGN_COUNTRIES) {
    const setA = adjacencyMap.get(c.code)!;
    for (const neighborCode of c.borders) {
      if (!countryByCode.has(neighborCode)) continue;
      setA.add(neighborCode);
      adjacencyMap.get(neighborCode)!.add(c.code);
    }
  }

  // 2. Parse local world-atlas/countries-110m.json polygons + TopoJSON topology neighbors
  const geometries = worldAtlas.objects.countries.geometries as any[];
  const topoNeighbors = neighbors(geometries);
  const fc = feature(worldAtlas, worldAtlas.objects.countries) as any;

  for (let i = 0; i < geometries.length; i++) {
    const code = extractFeatureCode(geometries[i]);
    if (!code || !countryByCode.has(code)) continue;

    // Supplement land-border adjacency with TopoJSON shared-arc neighbors
    const nIndices = topoNeighbors[i] || [];
    for (const ni of nIndices) {
      const nCode = extractFeatureCode(geometries[ni]);
      if (nCode && countryByCode.has(nCode) && nCode !== code) {
        adjacencyMap.get(code)!.add(nCode);
        adjacencyMap.get(nCode)!.add(code);
      }
    }

    // Collect outer polygon ring vertices (in radians) for border-to-border Haversine distance
    const feat = fc.features[i];
    const geom = feat?.geometry;
    if (!geom) continue;

    const coords: number[] = [];
    const pushRing = (ring: number[][]) => {
      if (!Array.isArray(ring)) return;
      // Stride slightly only for ultra-dense rings so vertex comparisons stay sub-millisecond
      const step = ring.length > 160 ? Math.ceil(ring.length / 140) : 1;
      for (let k = 0; k < ring.length; k += step) {
        const pt = ring[k];
        if (Array.isArray(pt) && pt.length >= 2) {
          coords.push(pt[1] * DEG_TO_RAD, pt[0] * DEG_TO_RAD);
        }
      }
    };

    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates?.[0])) {
      pushRing(geom.coordinates[0]);
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const poly of geom.coordinates) {
        if (Array.isArray(poly?.[0])) {
          pushRing(poly[0]);
        }
      }
    }

    if (coords.length >= 2) {
      countryVerticesRad.set(code, Float64Array.from(coords));
    }
  }
}

initCountriesGeometry();

function haversineRad(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const sinLat = Math.sin(dLat * 0.5);
  const sinLng = Math.sin(dLng * 0.5);
  const a = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function getCountryByCode(code: string): CountryEntry | undefined {
  return countryByCode.get(code);
}

/**
 * Resolve a user's country submission by exact code, canonical name, alias, or close typo match.
 */
export function resolveCountryInput(raw: string): CountryEntry | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  // Direct code match (e.g. from autocomplete selection)
  const directCode = countryByCode.get(trimmed) || countryByCode.get(trimmed.toUpperCase());
  if (directCode) return directCode;

  const norm = normalizeText(trimmed);
  if (!norm) return null;

  const exact = countryByNormName.get(norm);
  if (exact) return exact;

  // Careful typo fallback (only for inputs >= 4 chars so abbreviations don't false-match)
  if (norm.length >= 4) {
    let best: CountryEntry | null = null;
    let bestDist = Infinity;
    const maxAllowed = norm.length >= 7 ? 2 : 1;

    for (const [key, entry] of countryByNormName.entries()) {
      if (Math.abs(key.length - norm.length) > maxAllowed) continue;
      const d = levenshteinDistance(norm, key, maxAllowed);
      if (d <= maxAllowed && d < bestDist) {
        bestDist = d;
        best = entry;
      }
    }
    if (best) return best;
  }

  return null;
}

/**
 * Compute border-to-border minimum Haversine distance in km between two sovereign countries.
 * Returns { distanceKm: 0, isAdjacent: true } immediately when they share a land border.
 */
export function computeCountryDistance(
  codeA: string,
  codeB: string
): { distanceKm: number; isAdjacent: boolean } {
  if (codeA === codeB) {
    return { distanceKm: 0, isAdjacent: false };
  }

  const cacheKey = codeA < codeB ? `${codeA}::${codeB}` : `${codeB}::${codeA}`;
  const cached = distanceCache.get(cacheKey);
  if (cached) return cached;

  if (adjacencyMap.get(codeA)?.has(codeB)) {
    const res = { distanceKm: 0, isAdjacent: true };
    distanceCache.set(cacheKey, res);
    return res;
  }

  const countryA = countryByCode.get(codeA);
  const countryB = countryByCode.get(codeB);
  if (!countryA || !countryB) {
    return { distanceKm: 10000, isAdjacent: false };
  }

  const vertsA =
    countryVerticesRad.get(codeA) ||
    Float64Array.from([countryA.lat * DEG_TO_RAD, countryA.lng * DEG_TO_RAD]);
  const vertsB =
    countryVerticesRad.get(codeB) ||
    Float64Array.from([countryB.lat * DEG_TO_RAD, countryB.lng * DEG_TO_RAD]);

  let minKm = Infinity;
  for (let i = 0; i < vertsA.length; i += 2) {
    const lat1 = vertsA[i];
    const lng1 = vertsA[i + 1];
    for (let j = 0; j < vertsB.length; j += 2) {
      const km = haversineRad(lat1, lng1, vertsB[j], vertsB[j + 1]);
      if (km < minKm) {
        minKm = km;
        if (minKm < 5) break;
      }
    }
    if (minKm < 5) break;
  }

  const distanceKm = Math.max(1, Math.round(minKm));
  const res = { distanceKm, isAdjacent: false };
  distanceCache.set(cacheKey, res);
  return res;
}

/**
 * Map distance (km) or correct match onto Sangeetkar's refined eye-friendly thermal scale.
 */
export function classifyGlobleThermal(
  isCorrect: boolean,
  distanceKm: number,
  isAdjacent: boolean
): { tier: GlobleThermalTier; colorHex: string } {
  if (isCorrect) {
    return { tier: 'correct', colorHex: GLOBLE_THERMAL_COLORS.correct };
  }
  if (isAdjacent || distanceKm < 1000) {
    return { tier: 'hot', colorHex: GLOBLE_THERMAL_COLORS.hot };
  }
  if (distanceKm <= 3000) {
    return { tier: 'warm', colorHex: GLOBLE_THERMAL_COLORS.warm };
  }
  if (distanceKm <= 7000) {
    return { tier: 'medium', colorHex: GLOBLE_THERMAL_COLORS.medium };
  }
  return { tier: 'cold', colorHex: GLOBLE_THERMAL_COLORS.cold };
}
