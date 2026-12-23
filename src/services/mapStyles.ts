// Map looks for the places map. Default: OpenFreeMap vector tiles (OpenStreetMap data, free, no key) drawn with
// MapLibre, with labels in the app language (Hebrew → English → local name). Others: plain OSM raster (local
// language), Esri satellite imagery, satellite + labels, OpenTopoMap terrain.
export type MapStyle = 'streets' | 'osm' | 'satellite' | 'hybrid' | 'topo';
export type MapLang = 'he' | 'en' | 'local';
export const MAP_STYLE_LABEL: Record<MapStyle, string> = { streets: 'רגילה – בשפה שנבחרה', osm: 'רגילה – שמות מקומיים', satellite: 'לוויין', hybrid: 'לוויין + שמות', topo: 'טופוגרפית' };
export const MAP_LANG_LABEL: Record<MapLang, string> = { he: 'עברית', en: 'English', local: 'שפה מקומית' };

export const OFM_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
export const OFM_ATTR = '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
export const RASTER = {
  osm: [
    { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
    { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attribution: 'Tiles © <a href="https://www.esri.com">Esri</a> · © OpenStreetMap' },
  ],
  satellite: [{ url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attribution: 'Imagery © <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics' }],
  topo: [{ url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png', maxZoom: 17, attribution: '© <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA) · © OpenStreetMap' }],
};

/** Label expression for a language: the name in that language, then English, then the local name. */
export function labelExpr(lang: MapLang): any {
  if (lang === 'local') return ['get', 'name'];
  const chain = lang === 'he' ? ['name:he', 'name:en', 'name_en', 'name'] : ['name:en', 'name_en', 'name:latin', 'name'];
  return ['coalesce', ...chain.map(k => ['get', k])];
}
const usesName = (v: any) => JSON.stringify(v ?? '').includes('name');

/**
 * Adapts a MapLibre style: labels in the chosen language; `labelsOnly` keeps just text/icons (and road lines) on a
 * transparent background, for drawing over satellite imagery.
 */
export function localizeStyle(style: any, lang: MapLang, labelsOnly = false): any {
  const s = JSON.parse(JSON.stringify(style));
  s.layers = (s.layers ?? []).filter((l: any) => !labelsOnly || l.type === 'symbol' || (l.type === 'line' && /road|highway|transportation|boundary/i.test(l.id)))
    .map((l: any) => {
      if (l.type === 'symbol' && l.layout && usesName(l.layout['text-field'])) l.layout = { ...l.layout, 'text-field': labelExpr(lang) };
      if (labelsOnly && l.type === 'symbol') l.paint = { ...l.paint, 'text-halo-color': 'rgba(0,0,0,0.75)', 'text-color': '#ffffff', 'text-halo-width': 1.4 };
      return l;
    });
  return s;
}
