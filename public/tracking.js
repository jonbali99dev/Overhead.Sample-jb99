export const metresFromFeet = feet => feet * 0.3048;

export function closestApproach(a, site) {
  if (![a.lat,a.lon,a.track,a.gs].every(Number.isFinite) || a.gs < 50) return null;
  const y=(a.lat-site.lat)*111.195, x=(a.lon-site.lon)*111.195*Math.cos(site.lat*Math.PI/180);
  const heading=a.track*Math.PI/180, speed=a.gs*1.852/3600;
  const vx=Math.sin(heading)*speed, vy=Math.cos(heading)*speed;
  const seconds=-(x*vx+y*vy)/(speed*speed);
  const currentDistance=Math.hypot(x,y);
  const closestEast=x+vx*seconds, closestNorth=y+vy*seconds;
  const closestDistance=Math.hypot(closestEast,closestNorth);
  const closestDirection=closestDistance<0.005?'overhead':
    Math.abs(closestEast)>Math.abs(closestNorth)?(closestEast>0?'east':'west'):(closestNorth>0?'north':'south');
  return {seconds,distance:seconds<0?currentDistance:closestDistance,currentDistance,closestDistance,closestDirection};
}
export function candidates(aircraft, settings, now=Date.now(), report=()=>{}) {
 const offset=settings.offsetKm||0;
 const bearing=(settings.offsetBearing||0)*Math.PI/180;
 const triggerSite=offset?{
  lat:settings.lat+Math.cos(bearing)*offset/111.195,
  lon:settings.lon+Math.sin(bearing)*offset/(111.195*Math.cos(settings.lat*Math.PI/180))
 }:settings;
 return aircraft.flatMap(a=>{
  const reject=reason=>{report(a,reason);return [];};
  const age=a.seen_pos+Math.max(0,(now-(a.observedAt??now))/1000);
  if(!Number.isFinite(a.alt_baro)||a.alt_baro<150)return reject('ground-or-missing-altitude');
  if(metresFromFeet(a.alt_baro)>settings.altitudeMeters)return reject('above-altitude-limit');
  if(!Number.isFinite(a.seen_pos)||a.seen_pos<0||!Number.isFinite(age))return reject('unverified-position-age');
  if(age>20)return reject('stale-position');
  const position={...a};
  if(Number.isFinite(a.track)&&Number.isFinite(a.gs)){
    const km=a.gs*1.852/3600*age, rad=a.track*Math.PI/180;
    position.lat+=Math.cos(rad)*km/111.195;
    position.lon+=Math.sin(rad)*km/(111.195*Math.cos(settings.lat*Math.PI/180));
  }
  const approach=closestApproach(position,settings);
  if(!approach)return reject('missing-position-heading-or-speed');
  const trigger=offset?closestApproach(position,triggerSite):approach;
  if(trigger.distance>settings.radius)return reject('outside-pass-radius');
  if(trigger.seconds < -8)return reject('pass-ended');
  if(trigger.seconds>settings.lead)return reject('not-yet-due');
  return [{...a,...approach,triggerSeconds:trigger.seconds}];
 }).sort((a,b)=>a.triggerSeconds-b.triggerSeconds);
}


// Lead controls the start; the animation centre meets the predicted trigger pass.
export function liveAnimationTime(seconds, duration) {
 return Math.max(0, Math.min(duration * 1000, (duration / 2 - seconds) * 1000));
}
export function canStartLiveFlight(active, elapsed, duration) {
 return !active || (!active.demo && elapsed >= duration * 500);
}
