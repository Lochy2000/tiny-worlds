// config.js: constants only. Palette, board size, seasons.
// Pure data, no DOM, so the logic modules can be tested in Node.

export const SIZE = 9;              // board is SIZE by SIZE tiles
export const START_SETTLED = 40;    // about half the board on arrival
export const SPEEDS = [1, 2, 4];    // auto-collapse speed steps
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

export const COL = {
  paper: '#F3EFE6', ink: '#1A1714', brick: '#A63A2A',
  ochre: '#C98A1B', teal: '#2E6E7E', sand: '#D9C3A3',
  green: '#4A6B3F', greenLight: '#6E8B57', stone: '#8A8178',
  cream: '#EFE6D2', roofDark: '#7A4A32', water: '#2E6E7E',
  waterLight: '#4E93A4', road: '#C9B18C', cliff: '#9A7B5A', cliffDark: '#7A5F45'
};
