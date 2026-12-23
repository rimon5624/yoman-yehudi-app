import { describe, it, expect } from 'vitest';
import { localizeStyle, labelExpr } from '../src/services/mapStyles';

const style = { version: 8, sources: {}, layers: [
  { id: 'background', type: 'background' },
  { id: 'water', type: 'fill' },
  { id: 'road_primary', type: 'line' },
  { id: 'place_city', type: 'symbol', layout: { 'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']] } },
  { id: 'housenumber', type: 'symbol', layout: { 'text-field': '{housenumber}' } },
  { id: 'poi', type: 'symbol', layout: { 'text-field': '{name}' }, paint: { 'text-color': '#333' } },
] };
describe('map labels in the app language', () => {
  it('Hebrew → English → local name; house numbers untouched', () => {
    const s = localizeStyle(style, 'he');
    expect(s.layers.find((l: any) => l.id === 'place_city').layout['text-field']).toEqual(['coalesce', ['get', 'name:he'], ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']]);
    expect(s.layers.find((l: any) => l.id === 'housenumber').layout['text-field']).toBe('{housenumber}');
    expect(s.layers.length).toBe(6);
    expect(style.layers[3].layout!['text-field']).toEqual(['coalesce', ['get', 'name_en'], ['get', 'name']]); // original untouched
  });
  it('local and English', () => {
    expect(labelExpr('local')).toEqual(['get', 'name']);
    expect(labelExpr('en')[1]).toEqual(['get', 'name:en']);
  });
  it('labels-only (over satellite): symbols and roads, no background or fills, light text', () => {
    const s = localizeStyle(style, 'he', true);
    expect(s.layers.map((l: any) => l.id)).toEqual(['road_primary', 'place_city', 'housenumber', 'poi']);
    expect(s.layers.find((l: any) => l.id === 'poi').paint['text-color']).toBe('#ffffff');
  });
});
