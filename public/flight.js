import {aircraftModelCode} from './model-code.js';
export {defaults,cleanConfig} from './config.js';
export {aircraftModelCode} from './model-code.js';
import {aircraftShapes,aircraftLabelAnchors} from './aircraft-shapes.js';

const AIRPORT={lat:-33.9461,lon:151.1772};
export function inbound(a,route){
 if(route?.destinationCode==='SYD'||route?.destinationCode==='YSSY')return true;
 if(route?.originCode==='SYD'||route?.originCode==='YSSY')return false;
 const rad=a.track*Math.PI/180;
 const east=(AIRPORT.lon-a.lon)*Math.cos(a.lat*Math.PI/180),north=AIRPORT.lat-a.lat;
 return Math.sin(rad)*east+Math.cos(rad)*north>=0;
}
export function fliesRight(aircraft, route, config) {
 if(config.crossingDirection==='heading'&&Number.isFinite(aircraft.track)){
  const across=Math.sin((aircraft.track-config.wallBearing)*Math.PI/180);
  if(Math.abs(across)>0.05)return across>0;
 }
 return inbound(aircraft,route);
}
export function silhouetteKey(type) {
 const code = typeof type === 'string' ? type.trim().toUpperCase() : '';
 if (code === 'A388') return 'jumbo';
 if (/^(B74|A34)/.test(code)) return 'fourEngine';
 if (/^(A30|A310|A33|A35|B76|B77|B78|MD11|DC10)/.test(code)) return 'widebody';
 if (/^(AT[47]|DH8|SF34|E120|JS[34]|F50|D228|D328)/.test(code)) return 'turboprop';
 if (/^(E1[3479]|E2[79]|CRJ|F70|F100|BCS)/.test(code)) return 'regional';
 return 'narrowbody';
}


export function planeSizeFor(config, aircraftType) {
 return config.aircraftSizes?.[aircraftModelCode(aircraftType)] ??
  config.planeSizes?.[silhouetteKey(aircraftType)] ?? config.planeSize;
}

// Missing variants use a related airframe, never an invented exact contour.
export const aircraftShapeAliases = {
 E175:'E170', E75L:'E170', E75S:'E170', E190:'E195', E290:'E195', E295:'E195',
 AT43:'AT45', AT44:'AT45', AT46:'AT45', AT72:'AT75', AT73:'AT75', AT76:'AT75',
 DH8A:'DH8C', DH8B:'DH8C', B736:'B737', B37M:'B38M', B3XM:'B39M',
 A319:'A318', A330:'A333', A350:'A359', B777:'B772', B787:'B789',
 F70:'E170', F100:'E195', E135:'CRJ2', E145:'CRJ2', E140:'CRJ2', E120:'SF34'
};
export function aircraftShapeCode(type) {
 const code=aircraftModelCode(type);
 return Object.hasOwn(aircraftShapes,code)?code:aircraftShapeAliases[code]||'B738';
}
export function planeShape(thickness, aircraftType) {
 const code=aircraftShapeCode(aircraftType);
 return {
  code, outline:aircraftShapes[code],
  // Small contour expansion keeps the existing control without distorting
  // wingspan, engines, or the proportions of the fuselage.
  strokeWidth:Math.max(0,Math.min(100,Number(thickness)||0))*0.12
 };
}

export function flightLabelLayout(config,aircraftType,right=true) {
 const planeScale=planeSizeFor(config,aircraftType)/100;
 const anchor=aircraftLabelAnchors[aircraftShapeCode(aircraftType)];
 return {
  left:50+(anchor-500)/10*planeScale*(right?1:-1),
  scale:planeScale*(config.flightInfoScale??100)/100
 };
}
