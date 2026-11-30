function estimatedRoute(origin, destination) {
 if ((!origin && !destination) || (origin && origin.code === destination?.code)) return null;
 return {
  ...(origin && {origin: origin.name, originCode: origin.code}),
  ...(destination && {destination: destination.name, destinationCode: destination.code}),
  estimated: true
 };
}

export function normalizeRoute(raw){
 const data=Array.isArray(raw)?raw[0]:raw;
 if(data?.plausible!==true)return null;
 const codes=typeof data.airport_codes==='string'?data.airport_codes.split('-'):null;
 const airports=Array.isArray(data._airports)?data._airports:[];
 if((codes&&codes.length!==2)||airports.length>2)return null;
 const airport=(item,fallback)=>{
  const code=String(item?.iata||item?.icao||fallback||'').trim().toUpperCase();
  if(!/^[A-Z0-9]{3,4}$/.test(code))return null;
  const name=String(item?.location||item?.city||item?.name||'').trim();
  return {code,name:name||airportCities[code]||code};
 };
 // An unlabelled singleton has no reliable endpoint position.
 return estimatedRoute(
  airport(airports.length===2?airports[0]:null,codes?.[0]),
  airport(airports.length===2?airports[1]:null,codes?.[1])
 );
}

export function normalizeStandingRoute(raw, callsign, position) {
 const route = raw?.response?.flightroute;
 if (!route || route.callsign_icao !== callsign) return null;

 const origin = standingAirport(route.origin);
 const destination = standingAirport(route.destination);
 if (!origin || !destination || origin.code === destination.code) return null;

 // A standing route may be stale. Require the aircraft to be near one end.
 const nearby = [route.origin, route.destination].some(airport => {
  if (!Number.isFinite(airport.latitude) || !Number.isFinite(airport.longitude)) return false;
  const north = (airport.latitude - position.lat) * 111.195;
  const east = (airport.longitude - position.lon) * 111.195 * Math.cos(position.lat * Math.PI / 180);
  return Math.hypot(north, east) <= 35;
 });
 if (!nearby) return null;

 return {
  origin: origin.name,
  destination: destination.name,
  originCode: origin.code,
  destinationCode: destination.code,
  airline: typeof route.airline?.name === 'string' ? route.airline.name : undefined,
  ...(/^[A-Z0-9]{2}$/.test(route.airline?.iata || '') && {airlineCode: route.airline.iata}),
  estimated: true,
  source: 'adsbdb'
 };
}

function standingAirport(airport) {
 if (!airport) return null;
 const code = String(airport.iata_code || airport.icao_code || '').trim();
 const name = String(airport.municipality || airport.name || code).trim();
 return code && name ? {code, name} : null;
}


const airportCities = {
 SYD: 'Sydney', MEL: 'Melbourne', BNE: 'Brisbane', PER: 'Perth', ADL: 'Adelaide',
 CBR: 'Canberra', OOL: 'Gold Coast', CNS: 'Cairns', HBA: 'Hobart', DRW: 'Darwin',
 AKL: 'Auckland', CHC: 'Christchurch', NAN: 'Nadi', SIN: 'Singapore', HKG: 'Hong Kong',
 NRT: 'Tokyo', HND: 'Tokyo', LAX: 'Los Angeles', SFO: 'San Francisco', DXB: 'Dubai'
};

export function normalizeObservedRoute(route) {
 if (route?.source !== 'observed') return null;
 const airport = (icao, iata) => {
  const code = icao === 'YSSY' ? 'SYD' :
   /^[A-Z]{3}$/.test(iata ?? '') ? iata :
   /^[A-Z]{4}$/.test(icao ?? '') ? icao : null;
  return code ? { code, name: airportCities[code] ?? code } : null;
 };
 return estimatedRoute(airport(route.from, route.from_iata), airport(route.to, route.to_iata));
}
