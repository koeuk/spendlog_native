import { parseQuickEntry } from '../quickEntry';

describe('parseQuickEntry', () => {
  it.each([
    ['coffee 2.5', { item: 'Coffee', price: '2.5', currency: 'USD' }],
    ['$5 lunch', { item: 'Lunch', price: '5', currency: 'USD' }],
    ['noodles 8000r', { item: 'Noodles', price: '8000', currency: 'KHR' }],
    ['tuk tuk ៛6,000', { item: 'Tuk tuk', price: '6000', currency: 'KHR' }],
    ['spent 12 on groceries', { item: 'Groceries', price: '12', currency: 'USD' }],
  ])('%s', (text, expected) => {
    expect(parseQuickEntry(text)).toEqual(expected);
  });

  it('needs both an item and an amount', () => {
    expect(parseQuickEntry('coffee')).toBeNull();
    expect(parseQuickEntry('25')).toBeNull();
    expect(parseQuickEntry('')).toBeNull();
  });
});
