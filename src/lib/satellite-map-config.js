import L from 'leaflet';

/** Allow zooming out to see full orbital tracks while keeping bounds sane. */
export const SAT_MAP_MIN_ZOOM = 1;
export const SAT_MAP_MAX_ZOOM = 18;
export const SAT_MAP_MAX_BOUNDS = L.latLngBounds(L.latLng(-85, -180), L.latLng(85, 180));

/** Esri World Imagery base (no labels). */
export const SAT_IMAGERY_URL =
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
/** Country, city, and place labels over imagery. */
export const SAT_LABELS_URL =
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
export const SAT_IMAGERY_ATTRIBUTION =
    'Imagery &copy; <a href="https://www.esri.com/" rel="noopener noreferrer">Esri</a>, Maxar, Earthstar Geographics, and the GIS User Community';
export const SAT_LABELS_ATTRIBUTION =
    'Labels &copy; <a href="https://www.esri.com/" rel="noopener noreferrer">Esri</a>';
export const SAT_MAP_ATTRIBUTION = `${SAT_IMAGERY_ATTRIBUTION} · ${SAT_LABELS_ATTRIBUTION}`;